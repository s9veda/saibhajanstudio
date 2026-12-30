// Lists every file of the web build in its service worker, so the app can be saved for offline use.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = process.argv[2] ?? fileURLToPath(new URL('../src/dist', import.meta.url));
// The worker itself is not saved; `index.html` is saved as `/`.
const SKIP = new Set(['sw.js', 'index.html', 'metadata.json']);

// Nothing to do when the build went elsewhere or has no service worker.
if (!existsSync(join(dist, 'sw.js'))) process.exit(0);

const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(dist, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .filter((file) => !SKIP.has(file) && !file.endsWith('.map') && !file.split('/').pop().startsWith('.'))
  .sort();

const hash = createHash('sha256');
for (const file of ['index.html', ...files]) hash.update(file).update(readFileSync(join(dist, file)));
const build = hash.digest('hex').slice(0, 12);
// Encoded as a browser requests them: `[id]` stays as it is.
const urls = files.map((file) => new URL(`/${file}`, 'http://app').pathname);

const workerPath = join(dist, 'sw.js');
const worker = readFileSync(workerPath, 'utf8');
const filled = worker
  .replace("const BUILD = 'dev';", () => `const BUILD = '${build}';`)
  .replace('const PRECACHE = [];', () => `const PRECACHE = ${JSON.stringify(urls)};`);
if (!filled.includes(build)) throw new Error('sw.js has no place for the file list');
writeFileSync(workerPath, filled);
console.log(`Service worker saves ${urls.length} files (build ${build}).`);
