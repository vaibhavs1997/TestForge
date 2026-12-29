import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.close();
if (existsSync('.env') || existsSync('backend/.env')) {
  console.log('Existing environment preserved. Run npm run preflight to validate it.');
} else {
  const template = readFileSync('.env.example', 'utf8');
  const local = template.replace('TESTFORGE_AUTH_ENABLED=true',
    'TESTFORGE_AUTH_ENABLED=false\nTESTFORGE_BIND_HOST=127.0.0.1');
  writeFileSync('.env', local, { flag: 'wx', mode: 0o600 });
  console.log('Created .env for loopback-only development without login. Never deploy this file.');
}
