import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const entry = resolve(import.meta.dirname, '../backend/dist/worker.js');
if (!process.env.TESTFORGE_E2E_DATA_ROOT) throw new Error('E2E data directory required');
process.chdir(process.env.TESTFORGE_E2E_DATA_ROOT);
await import(pathToFileURL(entry).href);
