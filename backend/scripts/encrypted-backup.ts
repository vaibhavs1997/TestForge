import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, relative, dirname, isAbsolute } from 'node:path';
import { loadEnv } from '../src/config/loadEnv.js';
import { acquireMaintenanceStorageLock } from '../src/infrastructure/persistence/RuntimeStorageLock.js';
import { backupKey, encryptBackup, decryptBackup } from '../src/infrastructure/security/EncryptedBackup.js';

loadEnv();
const [operation, filename] = process.argv.slice(2);
if (!['create','restore'].includes(operation) || !filename) throw new Error('Usage: encrypted-backup create|restore <archive-file>');
const key = backupKey(process.env.TESTFORGE_BACKUP_KEY);
const release = await acquireMaintenanceStorageLock();
const temp = mkdtempSync(join(tmpdir(), 'testforge-encrypted-'));
try {
  const { BackupService } = await import('../src/interfaces/backup/BackupService.js');
  const service = new BackupService({ backupDir: temp, offline: true });
  if (operation === 'create') {
    const metadata = await service.createBackup();
    const files: Record<string,string> = {};
    let size = 0;
    function collect(dir: string) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const file = join(dir, entry.name);
        if (entry.isDirectory()) collect(file);
        else if (entry.isFile()) {
          size += statSync(file).size;
          if (size > 256 * 1024 * 1024) throw new Error('Backup exceeds 256 MiB limit.');
          files[relative(temp, file).replace(/\\/g, '/')] = readFileSync(file).toString('base64');
        } else throw new Error('Unsupported backup entry.');
      }
    }
    collect(join(temp, metadata.id));
    writeFileSync(resolve(filename), encryptBackup(Buffer.from(JSON.stringify(files)), key), { flag: 'wx', mode: 0o600 });
    console.log('Encrypted backup created.');
  } else {
    const archive = resolve(filename);
    if (statSync(archive).size > 360 * 1024 * 1024) throw new Error('Archive exceeds size limit.');
    const files = JSON.parse(decryptBackup(readFileSync(archive), key).toString('utf8')) as Record<string,string>;
    const ids = new Set<string>();
    for (const [name, content] of Object.entries(files)) {
      const parts = name.split('/');
      if (parts.length < 2 || !/^backup-[a-zA-Z0-9-]+$/.test(parts[0]) ||
        parts.some(p => !p || p === '.' || p === '..' || p.includes('\\') || p.includes(':')) ||
        typeof content !== 'string') throw new Error('Invalid archive path.');
      const target = resolve(temp, name);
      if (isAbsolute(relative(temp,target)) || relative(temp,target).startsWith('..')) throw new Error('Invalid archive path.');
      ids.add(parts[0]);
      mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
      writeFileSync(target, Buffer.from(content,'base64'), { flag: 'wx', mode: 0o600 });
    }
    if (ids.size !== 1) throw new Error('Invalid backup identity.');
    const result = await service.restoreBackup([...ids][0]);
    if (!result.success) throw new Error(result.message);
    console.log(result.message);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
  await release();
}
