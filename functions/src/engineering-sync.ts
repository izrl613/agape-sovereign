import {onSchedule} from "firebase-functions/v2/scheduler";
import {defineSecret} from "firebase-functions/params";
import {initializeApp} from "firebase-admin/app";
import {FieldValue, getFirestore} from "firebase-admin/firestore";
import {createHash} from "node:crypto";

const githubToken = defineSecret("ENGINEERING_GITHUB_TOKEN");
const linearApiKey = defineSecret("ENGINEERING_LINEAR_API_KEY");
const jiraBaseUrl = defineSecret("ENGINEERING_JIRA_BASE_URL");
const jiraEmail = defineSecret("ENGINEERING_JIRA_EMAIL");
const jiraApiToken = defineSecret("ENGINEERING_JIRA_API_TOKEN");
const notionToken = defineSecret("ENGINEERING_NOTION_TOKEN");
const notionDatabaseId = defineSecret("ENGINEERING_NOTION_DATABASE_ID");

const app = initializeApp();
const db = getFirestore(app, "agape-sovereign");
const project = "agape-sovereign";
const repository = "izrl613/agape-sovereign";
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
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, max);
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

async function readGitHub(): Promise<NormalizedRecord[]> {
  const token = githubToken.value();
  if (!token) return [];
  const data = await requestJson(
    `https://api.github.com/repos/${repository}/issues?state=all&per_page=${MAX_RECORDS}`,
    {headers: {Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}});
  return (Array.isArray(data) ? data : []).filter((x: any) => !x.pull_request).map((x: any) =>
    normalize("github", repository, "issue", x.id, x.title, x.body, x.state, x.labels?.map((l: any) => l.name).join(","),
      x.html_url, x.created_at, x.updated_at));
}

async function readLinear(): Promise<NormalizedRecord[]> {
  const key = linearApiKey.value();
  if (!key) return [];
  const data = await requestJson("https://api.linear.app/graphql", {
    method: "POST",
    headers: {"Authorization": key, "Content-Type": "application/json"},
    body: JSON.stringify({query: `query { issues(first: 100) { nodes { id identifier title description url createdAt updatedAt priority state { name } } } }`}),
  });
  if (data.errors?.length) throw new Error("linear_graphql_error");
  return (data.data?.issues?.nodes || []).map((x: any) =>
    normalize("linear", "AGA", "issue", x.id, x.title, x.description, x.state?.name, String(x.priority),
      x.url, x.createdAt, x.updatedAt));
}

async function readJira(): Promise<NormalizedRecord[]> {
  const base = jiraBaseUrl.value().replace(/\/$/, "");
  const email = jiraEmail.value();
  const token = jiraApiToken.value();
  if (!base || !email || !token) return [];
  const auth = Buffer.from(`${email}:${token}`).toString("base64");
  const data = await requestJson(`${base}/rest/api/3/search?jql=project%20%3D%20KAN%20ORDER%20BY%20updated%20DESC&maxResults=100&fields=summary,description,status,priority,created,updated`, {
    headers: {Authorization: `Basic ${auth}`, Accept: "application/json"},
  });
  return (data.issues || []).map((x: any) =>
    normalize("jira", "KAN", "issue", x.id, x.fields?.summary,
      typeof x.fields?.description === "string" ? x.fields.description : "",
      x.fields?.status?.name, x.fields?.priority?.name,
      `${base}/browse/${x.key}`, x.fields?.created, x.fields?.updated));
}

async function readNotion(): Promise<NormalizedRecord[]> {
  const token = notionToken.value();
  const databaseId = notionDatabaseId.value();
  if (!token || !databaseId) return [];
  const data = await requestJson(`https://api.notion.com/v1/databases/${databaseId}/query`, {
    method: "POST",
    headers: {Authorization: `Bearer ${token}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json"},
    body: JSON.stringify({page_size: 100}),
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
  secrets: [githubToken, linearApiKey, jiraBaseUrl, jiraEmail, jiraApiToken, notionToken, notionDatabaseId],
}, async () => {
  const startedAt = new Date().toISOString();
  const providers = [
    {name: "github", run: readGitHub},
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
  const summary = {project, database: "agape-sovereign", startedAt, finishedAt: new Date().toISOString(), outcomes, piiIncluded: false, secretsIncluded: false};
  await db.collection("engineeringSyncRuns").add({...summary, recordedAt: FieldValue.serverTimestamp()});
  const failures = outcomes.filter((x) => x.status === "failed");
  if (failures.length) throw new Error(`engineering_sync_partial_failure:${failures.map((x) => x.provider).join(",")}`);
});
