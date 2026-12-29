import { readFileSync, statSync } from 'node:fs';
import { evaluateTopologyEvidence } from '../infrastructure/readiness/TopologyEvidence.js';

function main() {
  const [file, ...extra] = process.argv.slice(2);
  if (!file || extra.length) {
    console.error('Usage: topology:evaluate -- <evidence-json-file>');
    process.exitCode = 2;
    return;
  }
  if (!statSync(file).isFile() || statSync(file).size > 1024 * 1024) throw new Error();
  const report = evaluateTopologyEvidence(JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')));
  console.log(JSON.stringify(report, null, 2));
  // The current runtime guard always blocks multi-replica deployment.
  process.exitCode = 1;
}
try { main(); } catch {
  console.error('Topology evidence could not be read or validated.');
  process.exitCode = 2;
}
