import { rehearseVolumeRestore } from '../infrastructure/recovery/VolumeRestoreRehearsal.js';

async function main() {
  const [dir, id, ...extra] = process.argv.slice(2);
  if (!dir || !id || extra.length) {
    console.error('Usage: recovery:rehearse -- <backup-directory> <backup-id>');
    process.exitCode = 2;
    return;
  }
  const result = await rehearseVolumeRestore(dir, id);
  console.log(JSON.stringify(result, null, 2));
}
main().catch(() => {
  console.error('Volume restore rehearsal failed. Check backup integrity and project ownership.');
  process.exitCode = 1;
});
