// Exercise the installed npm binary or the default Docker entrypoint on Linux.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [kind, target] = process.argv.slice(2);
assert.ok(['npm', 'docker'].includes(kind) && target, 'Expected npm <binary> or docker <image>');
const dir = await mkdtemp(join(tmpdir(), 'scimverify-'));
const config = join(dir, 'config.yaml');
const har = join(dir, 'result.har');
const auth = 'Bearer smoke';
let requireAuth = true;
const server = createServer((req, res) => {
    res.writeHead(requireAuth && !req.headers.authorization ? 401 : 200,
        { 'Content-Type': 'application/scim+json' });
    res.end('{"Resources":[]}');
});

try {
    await writeFile(config, 'requireAuthentication: true\n');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    const [command, args] = kind === 'docker'
        ? ['docker', ['run', '--rm', '--network=host', '-v', dir + ':/output',
            '-e', 'CONFIG_FILE=/output/config.yaml', '-e', 'HAR_FILE_NAME=/output/result.har',
            '-e', 'BASE_URL=' + url, '-e', 'AUTH_HEADER=' + auth, target]]
        : [target, ['--config', config, '--base-url', url, '--auth-header', auth, '--har-file', har]];
    const run = () => promisify(execFile)(command, args, { cwd: dir, timeout: 30000 });

    await run();
    const { log } = JSON.parse(await readFile(har, 'utf8'));
    assert.ok(log.entries.some(({ request }) => request.url === url + '/Users' &&
        request.headers.some(h => h.name.toLowerCase() === 'authorization' && h.value === auth)));

    // A provider accepting unauthenticated requests must fail verification.
    requireAuth = false;
    await assert.rejects(run, error => error.code === 1 &&
        error.stdout.includes('Authentication should be required'));
    console.log(kind + ' CLI passed the success, HAR and failure checks');
} finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
}
