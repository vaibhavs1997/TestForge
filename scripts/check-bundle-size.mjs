import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const dist = new URL('../frontend/dist/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', dist), 'utf8'));
const entry = Object.keys(manifest).find(key => manifest[key].isEntry);
if (!entry) throw new Error('No frontend entry found. Build the frontend first.');
const visited = new Set();
const files = new Set();
function visit(key) {
  if (visited.has(key)) return;
  visited.add(key);
  const chunk = manifest[key];
  if (!chunk) throw new Error('Missing manifest entry: ' + key);
  files.add(chunk.file);
  for (const css of chunk.css ?? []) files.add(css);
  for (const dependency of chunk.imports ?? []) visit(dependency);
}
visit(entry);
const sizes = await Promise.all([...files].map(async file => {
  const bytes = await readFile(new URL(file, dist));
  return { file, raw: bytes.length, gzip: gzipSync(bytes).length };
}));
const total = sizes.reduce((sum, file) => sum + file.gzip, 0);
const chunks = await Promise.all([...new Set(Object.values(manifest).map(chunk => chunk.file))]
  .filter(file => file.endsWith('.js')).map(async file => ({ file, bytes: (await readFile(new URL(file, dist))).length })));
chunks.sort((a, b) => b.bytes - a.bytes);
console.log('Initial static JS/CSS gzip: ' + (total / 1024).toFixed(1) + ' KiB');
console.log('Largest JavaScript chunks:');
for (const chunk of chunks.slice(0, 5)) console.log('  ' + chunk.file + ' ' + (chunk.bytes / 1024).toFixed(1) + ' KiB');
const initialBudget = 400 * 1024;
const chunkBudget = 450 * 1024;
if (total > initialBudget || chunks.some(chunk => chunk.bytes > chunkBudget)) {
  console.error('Bundle budget exceeded (400 KiB initial gzip, 450 KiB per JS chunk).');
  process.exitCode = 1;
}
