#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const API_BASE = 'https://saibhajanstudio-api.s9veda.org';
const R2_BUCKET = 'saibhajanstudio-media';
const FFMPEG_BIN = existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg';

function parseArgs(argv) {
  let dryRun = false;
  let deleteOriginals = false;
  let prefix = '';
  let backupDir = join(tmpdir(), 'r2-wav-backups');
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--delete-originals') deleteOriginals = true;
    else if (arg === '--prefix' && argv[i + 1]) {
      prefix = argv[i + 1];
      i += 1;
    } else if (arg === '--backup-dir' && argv[i + 1]) {
      backupDir = resolve(argv[i + 1]);
      i += 1;
    } else {
      console.error(`Unknown or incomplete argument: ${arg}`);
      process.exit(1);
    }
  }
  return { dryRun, deleteOriginals, prefix, backupDir };
}

function loadProdEnv() {
  const values = parseEnv(readFileSync(resolve(ROOT, 'env/.prod.vars'), 'utf8'));
  const apiOverride = resolve(ROOT, 'env/.prod.vars.api');
  if (existsSync(apiOverride)) {
    Object.assign(values, parseEnv(readFileSync(apiOverride, 'utf8')));
  }
  const url = values.TURSO_DATABASE_URL?.trim();
  const token = values.TURSO_AUTH_TOKEN?.trim();
  if (!url) throw new Error('TURSO_DATABASE_URL is missing in env/.prod.vars');
  return { tursoUrl: url, tursoToken: token || '' };
}

function resolveTursoHttpUrl(rawUrl) {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (trimmed.startsWith('libsql://')) return `https://${trimmed.slice('libsql://'.length)}`;
  if (trimmed.startsWith('wss://')) return `https://${trimmed.slice('wss://'.length)}`;
  if (trimmed.startsWith('ws://')) return `http://${trimmed.slice('ws://'.length)}`;
  return trimmed;
}

async function queryTurso(sql, params, { tursoUrl, tursoToken }) {
  const httpUrl = resolveTursoHttpUrl(tursoUrl);
  const headers = { 'Content-Type': 'application/json' };
  if (tursoToken) headers.Authorization = `Bearer ${tursoToken}`;
  const args = (params || []).map((p) => {
    if (p === null || p === undefined) return { type: 'null' };
    if (typeof p === 'number' && Number.isInteger(p)) return { type: 'integer', value: String(p) };
    if (typeof p === 'number') return { type: 'float', value: p };
    return { type: 'text', value: String(p) };
  });
  const res = await fetch(`${httpUrl}/v2/pipeline`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      requests: [
        { type: 'execute', stmt: { sql, args, want_rows: true } },
        { type: 'close' },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`Turso HTTP ${res.status}: ${await res.text()}`);
  }
  const payload = await res.json();
  const first = payload.results?.[0];
  if (!first) return [];
  if (first.type === 'error') {
    throw new Error(first.error?.message || 'Turso SQL error');
  }
  const cols = first.response?.result?.cols || [];
  const rows = first.response?.result?.rows || [];
  return rows.map((cells) => {
    const out = {};
    for (let i = 0; i < cells.length; i += 1) {
      const col = cols[i]?.name ?? String(i);
      const cell = cells[i];
      if (cell.type === 'null') out[col] = null;
      else if (cell.type === 'integer') out[col] = Number(cell.value);
      else if (cell.type === 'float') out[col] = Number(cell.value);
      else out[col] = cell.value ?? null;
    }
    return out;
  });
}

function encodeMediaKey(key) {
  return key
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function listAllR2Objects(prefix) {
  const objects = [];
  let cursor = null;
  do {
    const params = new URLSearchParams();
    if (prefix) params.set('prefix', prefix);
    if (cursor) params.set('cursor', cursor);
    params.set('limit', '1000');
    const res = await fetch(`${API_BASE}/media?${params.toString()}`);
    if (!res.ok) {
      throw new Error(`Failed to list R2 media (${res.status}): ${await res.text()}`);
    }
    const data = await res.json();
    objects.push(...(data.objects || []));
    cursor = data.truncated ? data.cursor : null;
  } while (cursor);
  return objects;
}

function runCmd(cmd, args) {
  const res = spawnSync(cmd, args, { cwd: ROOT, stdio: 'pipe', encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} failed (${res.status}):\n${res.stderr || res.stdout}`);
  }
  return res.stdout;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function rewriteWavRefs(node, keyMap) {
  if (typeof node === 'string') {
    let next = node;
    let changed = false;
    for (const [wavKey, mp3Key] of keyMap.entries()) {
      const pattern = new RegExp(`(^|\\/)${escapeRegExp(wavKey)}(?=[?#]|$)`, 'gi');
      const replaced = next.replace(pattern, `$1${mp3Key}`);
      if (replaced !== next) {
        next = replaced;
        changed = true;
      }
    }
    return { value: next, changed };
  }
  if (Array.isArray(node)) {
    let anyChanged = false;
    const mapped = node.map((item) => {
      const r = rewriteWavRefs(item, keyMap);
      if (r.changed) anyChanged = true;
      return r.value;
    });
    return { value: anyChanged ? mapped : node, changed: anyChanged };
  }
  if (node && typeof node === 'object') {
    let anyChanged = false;
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      const r = rewriteWavRefs(v, keyMap);
      if (r.changed) anyChanged = true;
      out[k] = r.value;
    }
    return { value: anyChanged ? out : node, changed: anyChanged };
  }
  return { value: node, changed: false };
}

function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function main() {
  const { dryRun, deleteOriginals, prefix, backupDir } = parseArgs(process.argv.slice(2));
  const prodEnv = loadProdEnv();
  const workDir = join(tmpdir(), 'r2-wav-convert');
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(workDir, { recursive: true });

  console.log(`Listing R2 objects from ${API_BASE}/media${prefix ? ` (prefix=${prefix})` : ''}...`);
  const objects = await listAllR2Objects(prefix);
  const wavObjects = objects.filter((obj) => obj.key.toLowerCase().endsWith('.wav'));

  if (wavObjects.length === 0) {
    console.log('No .wav files found.');
    return;
  }

  console.log(`Found ${wavObjects.length} .wav files (dryRun=${dryRun}, deleteOriginals=${deleteOriginals}):`);
  for (const obj of wavObjects) {
    console.log(`  - ${obj.key} (${formatMb(obj.size)})`);
  }

  const keyMap = new Map();
  const summaryRows = [];

  for (const obj of wavObjects) {
    const wavKey = obj.key;
    const mp3Key = wavKey.replace(/\.wav$/i, '.mp3');
    if (dryRun) {
      keyMap.set(wavKey, mp3Key);
      summaryRows.push({ wavKey, wavSize: obj.size, mp3Key, mp3Size: 0 });
      continue;
    }

    const inPath = join(workDir, wavKey);
    const outPath = join(workDir, mp3Key);
    mkdirSync(dirname(inPath), { recursive: true });
    mkdirSync(dirname(outPath), { recursive: true });

    const downloadUrl = `${API_BASE}/media/${encodeMediaKey(wavKey)}`;
    const dlRes = await fetch(downloadUrl);
    if (!dlRes.ok) {
      throw new Error(`Failed to download ${downloadUrl} (${dlRes.status})`);
    }
    const wavBuffer = Buffer.from(await dlRes.arrayBuffer());
    writeFileSync(inPath, wavBuffer);

    runCmd(FFMPEG_BIN, ['-y', '-i', inPath, '-vn', '-codec:a', 'libmp3lame', '-b:a', '192k', outPath]);
    const mp3Size = statSync(outPath).size;
    if (mp3Size <= 0) {
      throw new Error(`Converted MP3 is empty for ${wavKey}`);
    }

    runCmd('npx', [
      'wrangler',
      'r2',
      'object',
      'put',
      `${R2_BUCKET}/${mp3Key}`,
      '--remote',
      '--file',
      outPath,
      '--content-type',
      'audio/mpeg',
      '--cache-control',
      'public, max-age=31536000, immutable',
    ]);

    const headUrl = `${API_BASE}/media/${encodeMediaKey(mp3Key)}`;
    const headRes = await fetch(headUrl, { method: 'HEAD' });
    if (!headRes.ok) {
      throw new Error(`HEAD verification failed for ${headUrl} (${headRes.status})`);
    }
    const contentType = headRes.headers.get('content-type') || '';
    const contentLength = Number(headRes.headers.get('content-length'));
    if (!contentType.includes('audio/mpeg') || contentLength !== mp3Size) {
      throw new Error(
        `Verification mismatch for ${mp3Key}: type=${contentType}, remoteLength=${contentLength}, localLength=${mp3Size}`,
      );
    }

    keyMap.set(wavKey, mp3Key);
    summaryRows.push({ wavKey, wavSize: obj.size, mp3Key, mp3Size });
    console.log(
      `Converted & verified: ${wavKey} (${formatMb(obj.size)}) -> ${mp3Key} (${formatMb(mp3Size)})`,
    );
  }

  console.log('\nChecking presentation_templates in Turso...');
  const templates = await queryTurso(
    'SELECT id, name, template_json FROM presentation_templates',
    [],
    prodEnv,
  );

  const updatedTemplates = [];
  for (const row of templates) {
    if (typeof row.template_json !== 'string' || !row.template_json.trim()) continue;
    let parsed;
    try {
      parsed = JSON.parse(row.template_json);
    } catch {
      continue;
    }
    const result = rewriteWavRefs(parsed, keyMap);
    if (!result.changed) continue;

    const nextJson = JSON.stringify(result.value);
    JSON.parse(nextJson); // Verify output parses cleanly before saving.

    if (dryRun) {
      updatedTemplates.push({ id: row.id, name: row.name, bytesBefore: row.template_json.length, bytesAfter: nextJson.length });
      continue;
    }

    mkdirSync(backupDir, { recursive: true });
    const backupFile = join(backupDir, `template-backup-${row.id}.json`);
    writeFileSync(
      backupFile,
      JSON.stringify({ id: row.id, name: row.name, backedUpAt: new Date().toISOString(), template_json: parsed }, null, 2),
    );
    console.log(`Saved template backup: ${backupFile}`);

    await queryTurso(
      'UPDATE presentation_templates SET template_json = ? WHERE id = ?',
      [nextJson, row.id],
      prodEnv,
    );
    updatedTemplates.push({ id: row.id, name: row.name, bytesBefore: row.template_json.length, bytesAfter: nextJson.length });
  }

  if (deleteOriginals && !dryRun) {
    for (const wavKey of keyMap.keys()) {
      runCmd('npx', ['wrangler', 'r2', 'object', 'delete', `${R2_BUCKET}/${wavKey}`, '--remote']);
      console.log(`Deleted original WAV: ${wavKey}`);
    }
  }

  rmSync(workDir, { recursive: true, force: true });

  console.log('\n=== Summary ===');
  let totalWav = 0;
  let totalMp3 = 0;
  for (const row of summaryRows) {
    totalWav += row.wavSize;
    totalMp3 += row.mp3Size;
    console.log(`  ${row.wavKey}: ${formatMb(row.wavSize)} -> ${dryRun ? '(dry-run)' : formatMb(row.mp3Size)}`);
  }
  console.log(`Total WAV: ${formatMb(totalWav)} | Total MP3: ${dryRun ? '(dry-run)' : formatMb(totalMp3)}`);
  console.log(`Templates updated (${updatedTemplates.length}):`);
  for (const tpl of updatedTemplates) {
    console.log(`  - ${tpl.id} (${tpl.name})`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
