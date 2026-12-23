#!/usr/bin/env node
/**
 * Agape Sovereign AI — Built-in Privacy & Security Cleaner + Scanner
 * & SHA256ID Codebase / Directory / Git Repository Integrator.
 *
 * Modes:
 *   node scripts/sovereign-cleaner-scanner.mjs           # Scan + write SHA256ID manifest
 *   node scripts/sovereign-cleaner-scanner.mjs --clean   # Clean clutter/duplicates + scan + stamp
 *   node scripts/sovereign-cleaner-scanner.mjs --verify  # Strict verification gate (CI/pre-commit)
 *   node scripts/sovereign-cleaner-scanner.mjs --json    # Output JSON report
 *
 * Zero-Knowledge & Zero-PII:
 *   Never prints or stores secret values, PII, or credentials. Emits only
 *   non-secret file paths, counts, rule IDs, and deterministic SHA256IDs.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const args = new Set(process.argv.slice(2));
const DO_CLEAN = args.has('--clean');
const STRICT_VERIFY = args.has('--verify');
const JSON_OUTPUT = args.has('--json');
const SKIP_STAMP = args.has('--no-stamp');

const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  '.agent',
  '.agents',
  '.antigravity',
  '.artifact-data',
  '.claude',
  '.codex',
  '.spectra',
  'dist',
  'build',
  '.next',
  '.vite',
  '.firebase',
  '__pycache__',
  'venv',
  '.venv',
  'dataconnect',
  'dataconnect-generated',
  'dataconnect-admin-generated',
]);

const TEXT_EXT_RE = /\.(ts|tsx|js|jsx|mjs|cjs|json|py|md|html|css|rules|yml|yaml|sh|toml)$/i;
const DUPLICATE_FILE_RE = /(?: (?:2|3|4)| \(\d+\))(?:\.[^.]+)?$/;

const ALLOWLISTED_PUBLIC_WEB_KEY = 'AIzaSyAKooAY5zYjxsCrcSAXjm--a77GQ2E4u9g';
const SECRET_PATTERNS = [
  { id: 'PRIVATE_KEY_BLOCK', regex: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { id: 'AWS_ACCESS_KEY', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'GITHUB_PAT', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b/ },
  { id: 'SLACK_TOKEN', regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  {
    id: 'GOOGLE_API_KEY',
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/,
    allow: (match) => match === ALLOWLISTED_PUBLIC_WEB_KEY,
  },
];

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function safeExec(cmd) {
  try {
    return execSync(cmd, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function isTracked(relPath) {
  try {
    execSync(`git ls-files --error-unmatch "${relPath.replace(/"/g, '\\"')}"`, {
      cwd: ROOT,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

function walkFiles(dir, relBase = '', out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      if (DUPLICATE_FILE_RE.test(entry.name)) {
        out.push({ rel, full, isDir: true, isDuplicate: true });
        continue;
      }
      walkFiles(full, rel, out);
    } else {
      out.push({
        rel,
        full,
        isDir: false,
        isDuplicate: DUPLICATE_FILE_RE.test(entry.name),
      });
    }
  }
  return out;
}

function canonicalDuplicateTarget(relPath) {
  return relPath
    .replace(/ (?:2|3|4)(?=\.[^.]+$|$)/, '')
    .replace(/ \(\d+\)(?=\.[^.]+$|$)/, '');
}

function cleanClutter() {
  const actions = [];
  const entries = walkFiles(ROOT);

  // 1. Remove .DS_Store files outside .git/node_modules
  for (const item of entries) {
    if (!item.isDir && path.basename(item.rel) === '.DS_Store') {
      fs.rmSync(item.full, { force: true });
      actions.push({ action: 'REMOVED_DS_STORE', path: item.rel });
    }
  }

  // 2. Clean Finder duplicate files/symlinks (* 2.*, * 3.*, * 4.*, * (1).*)
  for (const item of entries) {
    if (!item.isDuplicate) continue;
    const canonicalRel = canonicalDuplicateTarget(item.rel);
    const canonicalFull = path.join(ROOT, canonicalRel);
    const tracked = isTracked(item.rel);

    if (fs.existsSync(canonicalFull)) {
      if (tracked) {
        safeExec(`git rm -f --ignore-unmatch "${item.rel.replace(/"/g, '\\"')}"`);
      }
      fs.rmSync(item.full, { recursive: true, force: true });
      actions.push({ action: 'REMOVED_DUPLICATE', path: item.rel, kept: canonicalRel });
    } else if (!item.isDir) {
      if (tracked) {
        safeExec(`git mv -f "${item.rel.replace(/"/g, '\\"')}" "${canonicalRel.replace(/"/g, '\\"')}"`);
      } else {
        fs.renameSync(item.full, canonicalFull);
      }
      actions.push({ action: 'RENAMED_ORPHAN_DUPLICATE', from: item.rel, to: canonicalRel });
    }
  }

  // 3. Remove accidental nested duplicate folder `agape-sovereign/` if present
  const nestedDir = path.join(ROOT, 'agape-sovereign');
  if (fs.existsSync(nestedDir) && fs.statSync(nestedDir).isDirectory() && !isTracked('agape-sovereign')) {
    fs.rmSync(nestedDir, { recursive: true, force: true });
    actions.push({ action: 'REMOVED_NESTED_DUPLICATE_DIR', path: 'agape-sovereign/' });
  }

  // 4. Clean stale test PDFs/reports in workspace_outputs/
  const woDir = path.join(ROOT, 'workspace_outputs');
  if (fs.existsSync(woDir)) {
    for (const name of fs.readdirSync(woDir)) {
      if (/^sovereign_report_test/i.test(name)) {
        fs.rmSync(path.join(woDir, name), { force: true });
        actions.push({ action: 'REMOVED_STALE_TEST_ARTIFACT', path: `workspace_outputs/${name}` });
      }
    }
  }

  return actions;
}

function scanRepository() {
  const entries = walkFiles(ROOT);
  const findings = [];
  const scannedCodePaths = [];

  const canonicalRoots = [
    'frontend/',
    'functions/src/',
    'agents/secure/',
    'plugins/',
    'scripts/',
  ];
  const canonicalFiles = new Set([
    'firestore.rules',
    'storage.rules',
    'database.rules.json',
    'firebase.json',
    'package.json',
  ]);

  const fileDigests = [];

  for (const item of entries) {
    if (item.isDuplicate) {
      findings.push({
        severity: 'MEDIUM',
        rule: 'DUPLICATE_CLUTTER',
        path: item.rel,
        detail: 'Duplicate Finder-style artifact present in project directory.',
      });
    }

    if (item.isDir) continue;

    if (path.basename(item.rel) === '.DS_Store') {
      findings.push({
        severity: 'LOW',
        rule: 'OS_METADATA_CLUTTER',
        path: item.rel,
        detail: 'macOS .DS_Store metadata file present.',
      });
      continue;
    }

    if (item.rel.startsWith('agape-sovereign/')) {
      findings.push({
        severity: 'MEDIUM',
        rule: 'NESTED_DUPLICATE_DIR',
        path: item.rel,
        detail: 'Accidental nested agape-sovereign/ directory present.',
      });
    }

    // Tracked secret .env checks
    if (/(?:^|\/)\.env(?:\.[^.]+)?$/.test(item.rel) && !/\.(?:example|sample|template|test|ci)$/.test(item.rel)) {
      if (isTracked(item.rel)) {
        findings.push({
          severity: 'CRITICAL',
          rule: 'TRACKED_ENV_SECRET',
          path: item.rel,
          detail: 'Non-template .env file is tracked by git.',
        });
      }
    }

    if (!TEXT_EXT_RE.test(item.rel)) continue;
    // Skip generated manifest itself from directory hash to keep hashing idempotent
    const isManifest = item.rel === 'frontend/data/sha256Manifest.json';
    const isWorkspaceOutput = item.rel.startsWith('workspace_outputs/');

    let content = '';
    try {
      const stat = fs.statSync(item.full);
      if (stat.size > 1_500_000) continue;
      content = fs.readFileSync(item.full, 'utf8');
    } catch {
      continue;
    }

    // Conflict marker scan
    if (!item.rel.startsWith('scripts/sovereign-cleaner-scanner') &&
        !item.rel.startsWith('scripts/check-frontend-quality') &&
        !item.rel.startsWith('scripts/git-autorepair')) {
      if (/^(?:<{7}|>{7})/m.test(content)) {
        findings.push({
          severity: 'CRITICAL',
          rule: 'MERGE_CONFLICT_MARKER',
          path: item.rel,
          detail: 'Unresolved git merge conflict marker detected.',
        });
      }
    }

    // Hardcoded secret scan
    if (!isWorkspaceOutput && item.rel !== '.gitleaks.toml') {
      for (const pat of SECRET_PATTERNS) {
        const matches = content.match(new RegExp(pat.regex.source, 'g'));
        if (!matches) continue;
        const realHits = pat.allow ? matches.filter((m) => !pat.allow(m)) : matches;
        if (realHits.length > 0) {
          findings.push({
            severity: 'CRITICAL',
            rule: pat.id,
            path: item.rel,
            detail: `Detected potential secret pattern (${pat.id}).`,
          });
        }
      }
    }

    // PII logging scan in active app code
    if (item.rel.startsWith('frontend/') || item.rel.startsWith('functions/src/')) {
      if (/console\.log\([^)]*(?:password|ssn|recoveryCode|secret)/i.test(content)) {
        findings.push({
          severity: 'HIGH',
          rule: 'PII_CONSOLE_LOG',
          path: item.rel,
          detail: 'Potential sensitive credential/PII logging in console.log.',
        });
      }
    }

    // Contribute to canonical directory SHA256ID
    if (!isManifest && (canonicalRoots.some((r) => item.rel.startsWith(r)) || canonicalFiles.has(item.rel))) {
      scannedCodePaths.push(item.rel);
      fileDigests.push(`${item.rel}:${sha256Hex(content)}`);
    }
  }

  // Verify zero-trust rules baselines
  const firestoreRules = fs.existsSync(path.join(ROOT, 'firestore.rules'))
    ? fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8')
    : '';
  const storageRules = fs.existsSync(path.join(ROOT, 'storage.rules'))
    ? fs.readFileSync(path.join(ROOT, 'storage.rules'), 'utf8')
    : '';
  const denyAllOk =
    firestoreRules.includes('allow read, write: if false;') &&
    storageRules.includes('allow read, write: if false;');
  if (!denyAllOk) {
    findings.push({
      severity: 'CRITICAL',
      rule: 'MISSING_DENY_ALL_RULE',
      path: 'firestore.rules / storage.rules',
      detail: 'Default deny-all catch-all rule missing.',
    });
  }

  // Count canonical 16 identity vectors in frontend/module-config.ts
  const modConfigText = fs.existsSync(path.join(ROOT, 'frontend/module-config.ts'))
    ? fs.readFileSync(path.join(ROOT, 'frontend/module-config.ts'), 'utf8')
    : '';
  const moduleIds = Array.from(modConfigText.matchAll(/^\s{2}([a-z_]+):\s*\{\r?\n\s{4}id:\s*'\1'/gm)).map((m) => m[1]);
  const modulesSha256Id = sha256Hex(
    `AGAPE-SOVEREIGN|MODULES16|SHA256ID|v1|${moduleIds.join(',')}|${sha256Hex(modConfigText)}`,
  ).toUpperCase();

  // Git repo metadata (zero PII — hashes & branch only)
  const gitBranch = safeExec('git rev-parse --abbrev-ref HEAD') || 'detached';
  const gitHead = safeExec('git rev-parse HEAD') || 'uninitialized';
  const gitTree = safeExec('git rev-parse HEAD^{tree}') || 'uninitialized';
  const gitRemote = safeExec('git remote get-url origin') || 'local';

  const gitRepoSha256Id = sha256Hex(
    `AGAPE-SOVEREIGN|GIT|SHA256ID|v1|${gitBranch}|${gitHead}|${gitTree}`,
  ).toUpperCase();
  const directorySha256Id = sha256Hex(
    `AGAPE-SOVEREIGN|DIR|SHA256ID|v1|${fileDigests.sort().join('\n')}`,
  ).toUpperCase();
  const codebaseSha256Id = sha256Hex(
    `AGAPE-SOVEREIGN|CODEBASE|SHA256ID|v1|${gitRepoSha256Id}|${directorySha256Id}|${modulesSha256Id}`,
  ).toUpperCase();

  return {
    scannedAt: new Date().toISOString(),
    git: {
      branch: gitBranch,
      head: gitHead,
      headShort: gitHead.slice(0, 12),
      tree: gitTree,
      remoteOrigin: gitRemote.replace(/\/\/[^@]+@/, '//***@'),
    },
    sha256Ids: {
      codebaseSha256Id,
      directorySha256Id,
      gitRepoSha256Id,
      modulesSha256Id,
    },
    coverage: {
      canonicalFilesHashed: scannedCodePaths.length,
      identityModulesVerified: moduleIds.length,
      moduleIds,
      denyAllRulesVerified: denyAllOk,
    },
    findings,
  };
}

function main() {
  const cleanActions = DO_CLEAN ? cleanClutter() : [];
  const report = scanRepository();

  const manifest = {
    version: 1,
    system: 'AGAPE-SOVEREIGN-SHA256ID',
    codebaseSha256Id: report.sha256Ids.codebaseSha256Id,
    directorySha256Id: report.sha256Ids.directorySha256Id,
    gitRepoSha256Id: report.sha256Ids.gitRepoSha256Id,
    modulesSha256Id: report.sha256Ids.modulesSha256Id,
    gitBranch: report.git.branch,
    gitHeadShort: report.git.headShort,
    canonicalFilesHashed: report.coverage.canonicalFilesHashed,
    identityModulesCount: report.coverage.identityModulesVerified,
    moduleIds: report.coverage.moduleIds,
    denyAllRulesVerified: report.coverage.denyAllRulesVerified,
    cleanStatus: report.findings.length === 0 ? 'CLEAN' : 'ISSUES_FOUND',
  };

  if (!SKIP_STAMP) {
    const manifestPath = path.join(ROOT, 'frontend', 'data', 'sha256Manifest.json');
    fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

    const woReportPath = path.join(ROOT, 'workspace_outputs', 'privacy-security-scan-report.json');
    fs.mkdirSync(path.dirname(woReportPath), { recursive: true });
    fs.writeFileSync(
      woReportPath,
      JSON.stringify({ ...report, cleanActions, manifest }, null, 2) + '\n',
    );
  }

  const criticalOrHigh = report.findings.filter(
    (f) => f.severity === 'CRITICAL' || f.severity === 'HIGH',
  );
  const clutterFindings = report.findings.filter(
    (f) =>
      f.rule === 'DUPLICATE_CLUTTER' ||
      f.rule === 'OS_METADATA_CLUTTER' ||
      f.rule === 'NESTED_DUPLICATE_DIR',
  );

  if (JSON_OUTPUT) {
    process.stdout.write(JSON.stringify({ cleanActions, ...report, manifest }, null, 2) + '\n');
  } else {
    console.log('============================================================');
    console.log('  AGAPE SOVEREIGN — PRIVACY & SECURITY CLEANER / SCANNER');
    console.log('============================================================');
    if (DO_CLEAN) {
      console.log(`  Clean actions applied: ${cleanActions.length}`);
    }
    console.log(`  Git Branch / HEAD:     ${report.git.branch} @ ${report.git.headShort}`);
    console.log(`  Files Hashed:          ${report.coverage.canonicalFilesHashed}`);
    console.log(`  Identity Modules:      ${report.coverage.identityModulesVerified}/16`);
    console.log(`  Zero-Trust Rules:      ${report.coverage.denyAllRulesVerified ? 'VERIFIED' : 'FAILED'}`);
    console.log(`  Codebase SHA256ID:     ${manifest.codebaseSha256Id}`);
    console.log(`  Directory SHA256ID:    ${manifest.directorySha256Id}`);
    console.log(`  Git Repo SHA256ID:     ${manifest.gitRepoSha256Id}`);
    console.log(`  Findings:              ${report.findings.length} total (${criticalOrHigh.length} critical/high, ${clutterFindings.length} clutter)`);
    for (const f of report.findings.slice(0, 20)) {
      console.log(`    - [${f.severity}] ${f.rule}: ${f.path} — ${f.detail}`);
    }
    console.log('============================================================');
  }

  if (STRICT_VERIFY && (criticalOrHigh.length > 0 || clutterFindings.length > 0)) {
    process.exit(1);
  }
}

main();
