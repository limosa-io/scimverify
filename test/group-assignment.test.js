import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { promisify } from 'node:util';

const groupId = 'urn:ietf:params:scim:schemas:core:2.0:Group';
const messages = 'urn:ietf:params:scim:api:messages:2.0:';
const user = { id: 'user-id', userName: 'bdoe' };
const group = { schemas: [groupId], id: 'g1', displayName: 'Team' };
const value = { name: 'value', required: true, mutability: 'immutable' };
const display = { name: 'display', mutability: 'readWrite' };
const type = { name: 'type', required: true, mutability: 'readWrite' };
const ref = { name: '$ref', required: true, mutability: 'immutable' };

function list(resource) {
    return {
        schemas: [messages + 'ListResponse'], Resources: [resource],
        totalResults: 1, itemsPerPage: 1, startIndex: 1
    };
}

function addMember(member) {
    return {
        schemas: [messages + 'PatchOp'],
        Operations: [{ op: 'add', path: 'members', value: [member] }]
    };
}

// Run the real verifier in a separate process so expected verification failures
// can be asserted without failing the parent test runner.
async function verify(t, { subAttributes, resource = user, bundled = false, configured = [] }) {
    const schema = {
        id: groupId, name: 'Group',
        attributes: [
            { name: 'displayName', required: true },
            { name: 'members', type: 'complex', multiValued: true, subAttributes }
        ]
    };
    const patches = [];
    const server = createServer(async (req, res) => {
        res.setHeader('Content-Type', 'application/scim+json');
        const send = body => res.end(JSON.stringify(body));
        switch (req.method + ' ' + req.url) {
            case 'GET /scim/v2/ResourceTypes':
                return send(list({ id: 'Group', name: 'Group', schema: groupId }));
            case 'GET /scim/v2/Schemas':
                return send(list(schema));
            case 'GET /scim/v2/Users':
                return send(list(resource));
            case 'GET /scim/v2/Groups':
                return send(list(group));
            case 'GET /scim/v2/Groups/g1':
                return send(group);
            case 'PATCH /scim/v2/Groups/g1': {
                let body = '';
                for await (const chunk of req) body += chunk;
                const patch = JSON.parse(body);
                patches.push(patch);
                const members = patch.Operations[0].value;
                if (subAttributes?.some(attr => attr.name === 'type' && attr.required &&
                    attr.mutability !== 'readOnly') && members[0].type !== 'User') {
                    res.statusCode = 400;
                    return send({ detail: 'members.type is required' });
                }
                return send({ ...group, members });
            }
            default:
                res.statusCode = 404;
                return send({ schemas: [messages + 'Error'] });
        }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const baseURL = `http://127.0.0.1:${server.address().port}/scim/v2/`;
    const config = {
        detectResourceTypes: true, detectSchema: !bundled,
        requireAuthentication: false, verifySorting: false, verifyPagination: false,
        groups: { enabled: true, operations: ['PATCH'], patch_tests: configured }
    };
    const result = await promisify(execFile)(process.execPath, ['scim.test.js'], {
        cwd: new URL('../', import.meta.url),
        env: { BASE_URL: baseURL, AUTH_HEADER: 'Bearer test', CONFIG: JSON.stringify(config) },
        timeout: 10000
    }).catch(error => {
        if (error.code !== 1) throw error;
        return error;
    });
    return { patches, baseURL, code: result.code ?? 0, output: result.stdout + result.stderr };
}

const legacy = { value: user.id, display: user.userName };
const location = 'https://provider.example/Users/123';
const custom = addMember({ value: 'another-id', type: 'Group' });

for (const scenario of [
    {
        name: 'issue #24 requires members.type',
        subAttributes: [value, { name: '', type: 'reference', mutability: 'immutable' }, display, type],
        expected: { ...legacy, type: 'User' }
    },
    {
        name: 'optional type is omitted', subAttributes: [value, display, { ...type, required: false }],
        expected: legacy
    },
    {
        name: 'immutable type and display can be set on initial assignment',
        subAttributes: [value, { ...display, mutability: 'immutable' }, { ...type, mutability: 'immutable' }],
        expected: { ...legacy, type: 'User' }
    },
    {
        name: 'required immutable reference uses meta.location',
        resource: { ...user, meta: { location } }, subAttributes: [value, ref],
        expected: { value: user.id, $ref: location }
    },
    {
        name: 'read-only fields are omitted', subAttributes: [value,
            { ...display, mutability: 'readOnly' }, { ...type, mutability: 'readOnly' }],
        expected: { value: user.id }
    },
    { name: 'missing subattributes preserve legacy behavior', expected: legacy },
    { name: 'bundled schema preserves legacy behavior', bundled: true, expected: legacy },
    {
        name: 'configured PATCH is sent unchanged', subAttributes: [value],
        configured: [{ request: custom }], expected: { value: user.id }
    }
]) {
    test(scenario.name, async t => {
        const { patches, code, output } = await verify(t, scenario);
        assert.deepEqual(patches, [
            ...(scenario.configured ?? []).map(patch => patch.request),
            addMember(scenario.expected)
        ]);
        assert.equal(code, 0, output);
    });
}

test('required reference preserves the SCIM base path and encodes the user ID', async t => {
    const resource = { ...user, id: 'a/b c' };
    const { patches, baseURL, code, output } = await verify(t, { resource, subAttributes: [value, ref] });
    assert.deepEqual(patches, [addMember({ value: resource.id, $ref: baseURL + 'Users/a%2Fb%20c' })]);
    assert.equal(code, 0, output);
});

test('unsupported required field fails before sending a PATCH', async t => {
    const { patches, code, output } = await verify(t, {
        subAttributes: [value, { name: 'tenantId', required: true }]
    });
    assert.deepEqual(patches, []);
    assert.equal(code, 1);
    assert.match(output, /unsupported required.*members\.tenantId/i);
});

test('a read-only member ID prevents assignment', async t => {
    const { patches, code, output } = await verify(t, {
        subAttributes: [{ ...value, mutability: 'readOnly' }]
    });
    assert.deepEqual(patches, []);
    assert.equal(code, 1);
    assert.match(output, /members\.value is read-only/);
});
