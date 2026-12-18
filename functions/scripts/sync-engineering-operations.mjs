import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'agape-sovereign';
const databaseId = process.env.FIRESTORE_DATABASE_ID || 'agape-sovereign';
const sourcePath = new URL('../../ops/engineering/operations-index.json', import.meta.url);
const raw = await readFile(sourcePath, 'utf8');
const source = JSON.parse(raw);
const sourceHash = createHash('sha256').update(raw).digest('hex');

const app = initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore(app, databaseId);
const importedAt = FieldValue.serverTimestamp();
const docs = [
  ['project', source.project],
  ['sourceOfTruth', source.sourceOfTruth],
  ['milestones', source.milestones],
  ['integrations', source.integrations],
  ['dataPolicy', source.dataPolicy],
];

const batch = db.batch();
for (const [id, payload] of docs) {
  const ref = db.collection('engineeringOperations').doc(id);
  batch.set(ref, {
    ...payload,
    schemaVersion: source.schemaVersion,
    sourceSystem: 'github',
    sourceRepository: source.project.repository,
    sourceBranch: source.project.defaultBranch,
    sourceHash,
    importedAt,
  }, { merge: true });
}
batch.set(db.collection('engineeringOperations').doc('syncManifest'), {
  projectId,
  databaseId,
  sourceHash,
  sourceRepository: source.project.repository,
  sourceBranch: source.project.defaultBranch,
  reportingBaseline: source.project.reportingBaseline,
  importedDocumentIds: docs.map(([id]) => id),
  importedAt,
  piiIncluded: false,
  secretsIncluded: false,
}, { merge: true });

await batch.commit();
console.log(JSON.stringify({
  status: 'success',
  projectId,
  databaseId,
  sourceHash,
  documents: [...docs.map(([id]) => id), 'syncManifest'],
  piiIncluded: false,
  secretsIncluded: false,
}));
