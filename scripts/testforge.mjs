#!/usr/bin/env node
// Run an approved suite using the public API. Credentials are supplied via environment.
import { writeFile } from 'node:fs/promises';
const args = process.argv.slice(2);
if (args.shift() !== 'run') { console.error('Usage: testforge run --project ID --suite ID'); process.exit(2); }
const options = {};
for (let i = 0; i < args.length; i += 2) {
  if (!['--project','--suite','--report','--output'].includes(args[i]) || !args[i+1]) {
    console.error('Usage: testforge run --project ID --suite ID [--report junit --output report.xml]');
    process.exit(2);
  }
  options[args[i].slice(2)] = args[i+1];
}
if (!options.project || !options.suite || !process.env.TESTFORGE_URL) {
  console.error('Set TESTFORGE_URL and supply --project and --suite.');
  process.exit(2);
}
const base = process.env.TESTFORGE_URL.replace(/\/$/, '');
if (new URL(base).protocol !== 'https:' && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(base)) {
  console.error('Use HTTPS or a loopback URL.');
  process.exit(2);
}
const escape = s => String(s).replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
try {
  const response = await fetch(base + '/api/projects/' + encodeURIComponent(options.project) +
    '/execution/suites/' + encodeURIComponent(options.suite) + '/execute', {
    method:'POST', headers: { 'content-type':'application/json',
      ...(process.env.TESTFORGE_TOKEN ? { authorization:'Bearer ' + process.env.TESTFORGE_TOKEN } : {}) },
    body:'{}', redirect:'error',
  });
  if (!response.ok) throw new Error('API returned HTTP ' + response.status);
  const body = await response.json();
  const runs = Array.isArray(body.data) ? body.data : [body.data];
  if (!runs.length || runs.some(r => !r || !r.status)) throw new Error('Invalid execution response.');
  const failed = runs.filter(r => r.status !== 'Completed' || r.summary?.failed || r.summary?.blocked || r.summary?.skipped || !r.summary?.totalSteps);
  if (options.report) {
    if (options.report !== 'junit' || !options.output) throw new Error('JUnit requires --output.');
    const cases = runs.map(r => '<testcase name="' + escape(r.id) + '">' +
      (failed.includes(r) ? '<failure message="Execution did not pass"/>' : '') + '</testcase>').join('');
    await writeFile(options.output, '<?xml version="1.0"?><testsuite tests="' + runs.length +
      '" failures="' + failed.length + '">' + cases + '</testsuite>');
  }
  console.log(JSON.stringify({ runs: runs.length, failed: failed.length }));
  process.exitCode = failed.length ? 1 : 0;
} catch (error) { console.error(error instanceof Error ? error.message : 'Execution failed.'); process.exitCode = 2; }
