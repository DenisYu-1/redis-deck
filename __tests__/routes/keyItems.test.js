const request = require('supertest');
const { createApp } = require('../../config/app');
const { execRedisCommand } = require('../../services/redis');
const {
    createTestHash,
    deleteTestKeys,
    keyExists,
    getKeyTTL
} = require('../helpers/testHelpers');
const {
    addGuardedConnection,
    removeConnections
} = require('../helpers/guardedConnections');

const RO = 'test-items-ro';
const CW = 'test-items-cw';
const app = createApp();
const env = () => global.TEST_CONNECTION_ID;
const KEY = 'test:items:hash';

const items = (key, body, connection = env()) =>
    request(app)
        .post(`/api/keys/${key}/items`)
        .query({ env: connection })
        .send(body);

const valueOf = async (key) => {
    const res = await request(app)
        .get(`/api/keys/${key}`)
        .query({ env: env() })
        .expect(200);
    return res.body.value;
};

beforeAll(() => {
    addGuardedConnection(RO, { readOnly: true });
    addGuardedConnection(CW, { confirmWrites: true });
});
afterAll(() => removeConnections(RO, CW));
beforeEach(() => deleteTestKeys('test:items:*', env()));
afterEach(() => deleteTestKeys('test:items:*', env()));

describe('POST /api/keys/:key/items on a hash', () => {
    beforeEach(async () => {
        await createTestHash(KEY, { a: '1', b: '2' }, env());
        await execRedisCommand(`EXPIRE ${KEY} 300`, env());
    });

    test('set changes a field value and keeps the TTL', async () => {
        await items(KEY, { op: 'set', field: 'a', value: 'new' }).expect(200);
        expect(await valueOf(KEY)).toEqual({ a: 'new', b: '2' });
        expect(await getKeyTTL(KEY, env())).toBeGreaterThan(0);
    });

    test('set with newField renames the field and keeps its value', async () => {
        await items(KEY, {
            op: 'set',
            field: 'a',
            newField: 'z',
            value: '1'
        }).expect(200);
        expect(await valueOf(KEY)).toEqual({ z: '1', b: '2' });
        expect(await getKeyTTL(KEY, env())).toBeGreaterThan(0);
    });

    test('rename onto an existing field is 409 and writes nothing', async () => {
        await items(KEY, {
            op: 'set',
            field: 'a',
            newField: 'b',
            value: '1'
        }).expect(409);
        expect(await valueOf(KEY)).toEqual({ a: '1', b: '2' });
    });

    test('add creates a field and keeps the TTL', async () => {
        await items(KEY, { op: 'add', field: 'c', value: '3' }).expect(200);
        expect(await valueOf(KEY)).toEqual({ a: '1', b: '2', c: '3' });
        expect(await getKeyTTL(KEY, env())).toBeGreaterThan(0);
    });

    test('remove deletes a field and keeps the TTL', async () => {
        await items(KEY, { op: 'remove', field: 'a' }).expect(200);
        expect(await valueOf(KEY)).toEqual({ b: '2' });
        expect(await getKeyTTL(KEY, env())).toBeGreaterThan(0);
    });

    test('removing the last field deletes the Key', async () => {
        await items(KEY, { op: 'remove', field: 'a' }).expect(200);
        await items(KEY, { op: 'remove', field: 'b' }).expect(200);
        expect(await keyExists(KEY, env())).toBe(false);
    });

    test('rejects an unknown op and a missing field', async () => {
        await items(KEY, { op: 'nope', field: 'a' }).expect(400);
        await items(KEY, { op: 'set', value: 'x' }).expect(400);
    });

    test('404 for a missing Key', async () => {
        await items('test:items:missing', {
            op: 'add',
            field: 'a',
            value: '1'
        }).expect(404);
    });
});

describe('POST /api/keys/:key/items write guard', () => {
    const body = { op: 'set', field: 'a', value: 'new' };
    beforeEach(() => createTestHash(KEY, { a: '1' }, env()));

    test('403 on a Read-only Connection, nothing written', async () => {
        await items(KEY, body, RO).expect(403);
        expect(await valueOf(KEY)).toEqual({ a: '1' });
    });

    test('428 on Confirm-writes without the Connection name', async () => {
        await items(KEY, body, CW).expect(428);
        expect(await valueOf(KEY)).toEqual({ a: '1' });
    });

    test('Confirm-writes passes with the Connection name', async () => {
        await items(KEY, body, CW).set('X-Confirm-Connection', CW).expect(200);
        expect(await valueOf(KEY)).toEqual({ a: 'new' });
    });
});

describe('POST /api/keys/:key/items on a set', () => {
    const SKEY = 'test:items:set';
    const members = async () => (await valueOf(SKEY)).slice().sort();

    beforeEach(async () => {
        await execRedisCommand(`SADD ${SKEY} a b`, env());
        await execRedisCommand(`EXPIRE ${SKEY} 300`, env());
    });

    test('add inserts a member and keeps the TTL', async () => {
        await items(SKEY, { op: 'add', value: 'c' }).expect(200);
        expect(await members()).toEqual(['a', 'b', 'c']);
        expect(await getKeyTTL(SKEY, env())).toBeGreaterThan(0);
    });

    test('set replaces a member and keeps the TTL', async () => {
        await items(SKEY, { op: 'set', member: 'a', value: 'z' }).expect(200);
        expect(await members()).toEqual(['b', 'z']);
        expect(await getKeyTTL(SKEY, env())).toBeGreaterThan(0);
    });

    test('remove deletes a member and keeps the TTL', async () => {
        await items(SKEY, { op: 'remove', member: 'a' }).expect(200);
        expect(await members()).toEqual(['b']);
        expect(await getKeyTTL(SKEY, env())).toBeGreaterThan(0);
    });

    test('removing the last member deletes the Key', async () => {
        await items(SKEY, { op: 'remove', member: 'a' }).expect(200);
        await items(SKEY, { op: 'remove', member: 'b' }).expect(200);
        expect(await keyExists(SKEY, env())).toBe(false);
    });

    test('rejects a missing member or value', async () => {
        await items(SKEY, { op: 'add' }).expect(400);
        await items(SKEY, { op: 'set', value: 'x' }).expect(400);
        await items(SKEY, { op: 'remove' }).expect(400);
    });
});
