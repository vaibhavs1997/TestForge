#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
const args = process.argv.slice(2);
const usage = 'testforge run --project ID (--suite ID | --workflow ID) [--report junit --output report.xml]';
const options = {};
function fail(message) { console.error(message); process.exitCode = 2; }
async function main() {
  if (args.shift() !== 'run') throw new Error(usage);
  for (let i = 0; i < args.length; i += 2) {
    if (!['--project','--suite','--workflow','--report','--output'].includes(args[i]) || !args[i+1] || options[args[i]]) throw new Error(usage);
    options[args[i]] = args[i+1];
  }
  if (!options['--project'] || Boolean(options['--suite']) === Boolean(options['--workflow']) || !process.env.TESTFORGE_URL) throw new Error(usage);
  if ((options['--report'] || options['--output']) && (options['--report'] !== 'junit' || !options['--output'])) throw new Error('JUnit requires --report junit --output FILE.');
  const url = new URL(process.env.TESTFORGE_URL);
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) throw new Error('Use HTTPS or a loopback URL without credentials.');
  const base = url.href.replace(/\/$/, '');
  const project = encodeURIComponent(options['--project']);
  const workflow = Boolean(options['--workflow']);
  const target = encodeURIComponent(options[workflow ? '--workflow' : '--suite']);
  const endpoint = workflow ? '/automation/workflows/' : '/execution/suites/';
  const response = await fetch(base + '/api/projects/' + project + endpoint + target + '/execute', {
    method: 'POST', headers: { 'content-type': 'application/json',
      ...(process.env.TESTFORGE_TOKEN ? { authorization: 'Bearer ' + process.env.TESTFORGE_TOKEN } : {}) },
    body: '{}', redirect: 'error', signal: AbortSignal.timeout(1800000)
  });
  if (!response.ok) throw new Error('API returned HTTP ' + response.status);
  const body = await response.json();
  const runs = Array.isArray(body.data) ? body.data : [body.data];
  if (!runs.length || runs.some(r => !r || !r.status)) throw new Error('Invalid execution response.');
  const failed = runs.filter(r => r.status !== 'Completed' || r.summary?.failed || r.summary?.blocked || (!workflow && r.summary?.skipped) || !r.summary?.totalSteps);
  const escape = s => String(s).replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
  if (options['--report']) {
    const cases = runs.map(r => '<testcase name="' + escape(r.id) + '">' +
      (failed.includes(r) ? '<failure message="Execution did not pass"/>' : '') + '</testcase>').join('');
    await writeFile(options['--output'], '<?xml version="1.0"?><testsuite tests="' + runs.length +
      '" failures="' + failed.length + '">' + cases + '</testsuite>');
  }
  console.log(JSON.stringify({ runs: runs.length, failed: failed.length }));
  process.exitCode = failed.length ? 1 : 0;
}
try { await main(); } catch (error) { fail(error instanceof Error ? error.message : 'Execution failed.'); }
