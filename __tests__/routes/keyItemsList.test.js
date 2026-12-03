const request = require('supertest');
const { createApp } = require('../../config/app');
const { execRedisCommand } = require('../../services/redis');
const {
    deleteTestKeys,
    keyExists,
    getKeyTTL
} = require('../helpers/testHelpers');

const app = createApp();
const env = () => global.TEST_CONNECTION_ID;
const KEY = 'test:itemlist:list';

const items = (body, key = KEY) =>
    request(app)
        .post(`/api/keys/${key}/items`)
        .query({ env: env() })
        .send(body);

const valueOf = async () => {
    const res = await request(app)
        .get(`/api/keys/${KEY}`)
        .query({ env: env() })
        .expect(200);
    return res.body.value;
};

beforeEach(async () => {
    await deleteTestKeys('test:itemlist:*', env());
    await execRedisCommand(`RPUSH ${KEY} a b c`, env());
    await execRedisCommand(`EXPIRE ${KEY} 300`, env());
});
afterEach(() => deleteTestKeys('test:itemlist:*', env()));

describe('POST /api/keys/:key/items on a list', () => {
    test('set replaces the Item at an index and keeps the TTL', async () => {
        await items({ op: 'set', index: 1, oldValue: 'b', value: 'B' }).expect(
            200
        );
        expect(await valueOf()).toEqual(['a', 'B', 'c']);
        expect(await getKeyTTL(KEY, env())).toBeGreaterThan(0);
    });

    test('set with a stale old value is 409 and writes nothing', async () => {
        const res = await items({
            op: 'set',
            index: 1,
            oldValue: 'zzz',
            value: 'B'
        }).expect(409);
        expect(res.body.error).toMatch(/reload/i);
        expect(await valueOf()).toEqual(['a', 'b', 'c']);
    });

    test('add appends at the tail and keeps the TTL', async () => {
        await items({ op: 'add', value: 'd' }).expect(200);
        expect(await valueOf()).toEqual(['a', 'b', 'c', 'd']);
        expect(await getKeyTTL(KEY, env())).toBeGreaterThan(0);
    });

    test('remove deletes the Item at the index, not its first twin', async () => {
        await execRedisCommand(`RPUSH ${KEY} a`, env());
        await items({ op: 'remove', index: 3, oldValue: 'a' }).expect(200);
        expect(await valueOf()).toEqual(['a', 'b', 'c']);
        expect(await getKeyTTL(KEY, env())).toBeGreaterThan(0);
    });

    test('remove with a stale old value is 409', async () => {
        await items({ op: 'remove', index: 0, oldValue: 'b' }).expect(409);
        expect(await valueOf()).toEqual(['a', 'b', 'c']);
    });

    test('removing the last Item deletes the Key', async () => {
        await items({ op: 'remove', index: 0, oldValue: 'a' }).expect(200);
        await items({ op: 'remove', index: 0, oldValue: 'b' }).expect(200);
        await items({ op: 'remove', index: 0, oldValue: 'c' }).expect(200);
        expect(await keyExists(KEY, env())).toBe(false);
    });

    test('rejects a missing or bad index', async () => {
        await items({ op: 'set', oldValue: 'a', value: 'x' }).expect(400);
        await items({ op: 'remove', index: -1, oldValue: 'a' }).expect(400);
    });
});
