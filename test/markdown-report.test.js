import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createMarkdownCollector } from '../src/markdownReport.js';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));

test('Markdown counts outcomes, escapes table cells and retains numeric diagnostics', () => {
  const collector = createMarkdownCollector();
  const error = { code: 'ERR_ASSERTION', message: 'Unexpected status', expected: 200, actual: 403 };
  collector.add({ type: 'test:pass', data: { nesting: 1, name: 'one|two' } });
  collector.add({ type: 'test:pass', data: { nesting: 1, name: 'skip', skip: 'no\ndata' } });
  collector.add({ type: 'test:fail', data: { nesting: 1, name: 'get', details: { error } } });
  collector.add({ type: 'test:fail', data: { nesting: 0, name: 'Users' } });
  const report = collector.render({ baseURL: 'invalid?secret' });
  assert.match(report, /3 tests — 1 passed, 1 failed, 1 skipped/);
  assert.ok(report.includes('one\\|two'));
  assert.ok(report.includes('no data'));
  assert.ok(report.includes('expected 200, got 403'));
  assert.doesNotMatch(report, /secret/);
});

test('the packed CLI writes reports for passing and failing runs', async t => {
  // Extract under the project so the packed CLI can resolve installed dependencies.
  const dir = await mkdtemp(path.join(root, '.markdown-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { stdout } = await exec('npm', ['pack', '--silent', '--ignore-scripts', '--pack-destination', dir], { cwd: root });
  await exec('tar', ['-xzf', stdout.trim()], { cwd: dir });
  const cwd = path.join(dir, 'package');
  const server = createServer((req, res) => {
    res.writeHead(req.headers.authorization ? 200 : 401).end('{}');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const host = '127.0.0.1:' + server.address().port;
  const env = { ...process.env, NO_PROXY: '127.0.0.1' };
  delete env.NODE_TEST_CONTEXT;
  const run = (...args) => exec(process.execPath, [
    'bin/scimverify.js', '-b', 'http://' + host + '/cli', '-a', 'Bearer private-header', ...args,
  ], { cwd, env });
  const read = name => readFile(path.join(cwd, name), 'utf8');

  const result = await run('-md');
  assert.match(result.stdout, /Markdown report written/);
  const original = await read('scim-results.md');
  assert.match(original, /3 passed, 0 failed/);

  await writeFile(path.join(cwd, 'config.yaml'),
    'baseURL: http://private-user:private-password@' + host + '/yaml?token=private-query#private-fragment\n');
  await assert.rejects(run('--markdown', 'custom report.md', '-c', 'config.yaml'), { code: 1 });
  const failed = await read('custom report.md');
  assert.ok(failed.includes('**Target:** http://' + host + '/yaml\n'));
  assert.match(failed, /Base URL contains query parameters/);
  assert.doesNotMatch(failed, /private-|token=|\/cli/);

  for (const args of [['-md', '-c', 'missing.yaml'], ['-md', 'src']]) {
    await assert.rejects(run(...args), error => {
      assert.equal(error.code, 1);
      assert.doesNotMatch(error.stdout, /Markdown report written/);
      assert.match(error.stderr, /Could not write Markdown report/);
      return true;
    });
  }
  assert.equal(await read('scim-results.md'), original);
});
