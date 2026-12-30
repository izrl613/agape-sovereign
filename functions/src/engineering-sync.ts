import {onSchedule} from "firebase-functions/v2/scheduler";
import {defineString} from "firebase-functions/params";
import {initializeApp} from "firebase-admin/app";
import {FieldValue, getFirestore} from "firebase-admin/firestore";
import {createHash} from "node:crypto";
import {processWebhookRetries} from "./webhookDelivery";

const linearApiKey = defineString("ENGINEERING_LINEAR_API_KEY", {default: ""});
const jiraBaseUrl = defineString("ENGINEERING_JIRA_BASE_URL", {default: ""});
const jiraEmail = defineString("ENGINEERING_JIRA_EMAIL", {default: ""});
const jiraApiToken = defineString("ENGINEERING_JIRA_API_TOKEN", {default: ""});
const notionToken = defineString("ENGINEERING_NOTION_TOKEN", {default: ""});
const notionDatabaseId = defineString("ENGINEERING_NOTION_DATABASE_ID", {default: ""});

const app = initializeApp();
const db = getFirestore(app, "agape-sovereign");
const project = "agape-sovereign";
const MAX_RECORDS = 100;
const REQUEST_TIMEOUT_MS = 15000;

type NormalizedRecord = {
  schemaVersion: 1;
  sourceSystem: string;
  sourceProject: string;
  sourceId: string;
  sourceUrl: string;
  recordType: string;
  title: string;
  summary: string;
  status: string;
  priority: string;
  createdAtSource: string | null;
  updatedAtSource: string | null;
  contentHash: string;
  observedAt: string;
  piiIncluded: false;
};

function safeText(value: unknown, max = 4000): string {
  if (typeof value !== "string") return "";
  return Array.from(value, (ch) => {
    const code = ch.charCodeAt(0);
    return code <= 0x1f || code === 0x7f ? " " : ch;
  }).join("").slice(0, max);
}

function hash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

async function requestJson(url: string, init: RequestInit): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {...init, signal: controller.signal});
    if (!response.ok) throw new Error(`provider_http_${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function normalize(sourceSystem: string, sourceProject: string, recordType: string,
  id: unknown, title: unknown, summary: unknown, status: unknown, priority: unknown,
  url: unknown, created: unknown, updated: unknown): NormalizedRecord {
  const base = {
    schemaVersion: 1 as const,
    sourceSystem,
    sourceProject,
    sourceId: safeText(String(id), 256),
    sourceUrl: safeText(url, 1000),
    recordType,
    title: safeText(title, 500),
    summary: safeText(summary, 4000),
    status: safeText(status, 100),
    priority: safeText(priority, 80),
    createdAtSource: typeof created === "string" ? created : null,
    updatedAtSource: typeof updated === "string" ? updated : null,
    observedAt: new Date().toISOString(),
    piiIncluded: false as const,
  };
  return {...base, contentHash: hash(base)};
}

async function ingest(records: NormalizedRecord[]): Promise<number> {
  let written = 0;
  for (let offset = 0; offset < records.length; offset += 400) {
    const batch = db.batch();
    for (const record of records.slice(offset, offset + 400)) {
      if (!record.sourceId || !record.title) continue;
      const key = hash([record.sourceSystem, record.sourceProject, record.sourceId]);
      const ref = db.collection("engineeringSync").doc(key);
      batch.set(ref, {
        ...record,
        sourceKey: key,
        lastObservedAt: FieldValue.serverTimestamp(),
        syncDirection: "inbound",
        syncState: "observed",
      }, {merge: true});
      written++;
    }
    await batch.commit();
  }
  return written;
}

async function readLinear(): Promise<NormalizedRecord[]> {
  const key = linearApiKey.value();
  if (!key) return [];
  const data = await requestJson("https://api.linear.app/graphql", {
    method: "POST",
    headers: {"Authorization": key, "Content-Type": "application/json"},
    body: JSON.stringify({query: `query { issues(first: ${MAX_RECORDS}) { nodes { id identifier title url createdAt updatedAt priority state { name } } } }`}),
  });
  if (data.errors?.length) throw new Error("linear_graphql_error");
  return (data.data?.issues?.nodes || []).map((x: any) =>
    normalize("linear", "AGA", "issue", x.id, x.title, "", x.state?.name, String(x.priority),
      x.url, x.createdAt, x.updatedAt));
}

async function readJira(): Promise<NormalizedRecord[]> {
  const base = jiraBaseUrl.value().replace(/\/$/, "");
  const email = jiraEmail.value();
  const token = jiraApiToken.value();
  if (!base || !email || !token) return [];
  const auth = Buffer.from(`${email}:${token}`).toString("base64");
  const data = await requestJson(`${base}/rest/api/3/search?jql=project%20%3D%20KAN%20ORDER%20BY%20updated%20DESC&maxResults=${MAX_RECORDS}&fields=summary,status,priority,created,updated`, {
    headers: {Authorization: `Basic ${auth}`, Accept: "application/json"},
  });
  return (data.issues || []).map((x: any) =>
    normalize("jira", "KAN", "issue", x.id, x.fields?.summary, "",
      x.fields?.status?.name, x.fields?.priority?.name,
      `${base}/browse/${x.key}`, x.fields?.created, x.fields?.updated));
}

async function readNotion(): Promise<NormalizedRecord[]> {
  const token = notionToken.value();
  const databaseId = notionDatabaseId.value();
  if (!token || !databaseId) return [];
  const data = await requestJson(`https://api.notion.com/v1/databases/${databaseId}/query`, {
    method: "POST",
    headers: {"Authorization": `Bearer ${token}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json"},
    body: JSON.stringify({page_size: MAX_RECORDS}),
  });
  return (data.results || []).map((x: any) => {
    const titleProperty = Object.values(x.properties || {}).find((p: any) => p.type === "title") as any;
    const title = (titleProperty?.title || []).map((t: any) => t.plain_text).join("");
    return normalize("notion", databaseId, "page", x.id, title, "", "published", "",
      x.url, x.created_time, x.last_edited_time);
  });
}

export const autonomousEngineeringSync = onSchedule({
  schedule: "every 15 minutes",
  timeZone: "Etc/UTC",
  region: "us-central1",
  memory: "256MiB",
  timeoutSeconds: 120,
  maxInstances: 1,
  serviceAccount: "firebase-adminsdk-fbsvc@agape-sovereign.iam.gserviceaccount.com",
}, async () => {
  const startedAt = new Date().toISOString();
  const providers = [
    {name: "linear", run: readLinear},
    {name: "jira", run: readJira},
    {name: "notion", run: readNotion},
  ];
  const outcomes: Array<{provider: string; status: string; count?: number; error?: string}> = [];
  for (const provider of providers) {
    try {
      const records = await provider.run();
      const count = await ingest(records);
      outcomes.push({provider: provider.name, status: records.length ? "read-and-ingested" : "not-configured-or-empty", count});
    } catch (error) {
      outcomes.push({provider: provider.name, status: "failed", error: error instanceof Error ? error.message : "unknown_error"});
    }
  }
  let webhookRetries = 0;
  try {
    webhookRetries = await processWebhookRetries();
  } catch (error) {
    console.error("webhook_retry_error", error instanceof Error ? error.message : "unknown_error");
  }
  const summary = {project, database: "agape-sovereign", startedAt, finishedAt: new Date().toISOString(), outcomes, webhookRetries, piiIncluded: false, secretsIncluded: false};
  await db.collection("engineeringSyncRuns").add({...summary, recordedAt: FieldValue.serverTimestamp()});
  const failures = outcomes.filter((x) => x.status === "failed");
  if (failures.length) throw new Error(`engineering_sync_partial_failure:${failures.map((x) => x.provider).join(",")}`);
});
