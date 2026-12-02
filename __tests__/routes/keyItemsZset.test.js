const request = require('supertest');
const { createApp } = require('../../config/app');
const { execRedisCommand } = require('../../services/redis');
const {
    createTestZSet,
    deleteTestKeys,
    keyExists,
    getKeyTTL
} = require('../helpers/testHelpers');

const app = createApp();
const env = () => global.TEST_CONNECTION_ID;
const KEY = 'test:itemz:zset';

const items = (body) =>
    request(app)
        .post(`/api/keys/${KEY}/items`)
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
    await deleteTestKeys('test:itemz:*', env());
    await createTestZSet(
        KEY,
        [
            { score: 1, value: 'a' },
            { score: 2, value: 'b' }
        ],
        env()
    );
    await execRedisCommand(`EXPIRE ${KEY} 300`, env());
});
afterEach(() => deleteTestKeys('test:itemz:*', env()));

describe('POST /api/keys/:key/items on a zset', () => {
    test('set changes a score and keeps the TTL', async () => {
        await items({ op: 'set', member: 'a', score: 9 }).expect(200);
        expect(await valueOf()).toEqual([
            { member: 'b', score: 2 },
            { member: 'a', score: 9 }
        ]);
        expect(await getKeyTTL(KEY, env())).toBeGreaterThan(0);
    });

    test('set with newMember renames and keeps the score', async () => {
        await items({
            op: 'set',
            member: 'a',
            newMember: 'z',
            score: 1
        }).expect(200);
        expect(await valueOf()).toEqual([
            { member: 'z', score: 1 },
            { member: 'b', score: 2 }
        ]);
        expect(await getKeyTTL(KEY, env())).toBeGreaterThan(0);
    });

    test('rename onto an existing member is 409 and writes nothing', async () => {
        await items({
            op: 'set',
            member: 'a',
            newMember: 'b',
            score: 1
        }).expect(409);
        expect(await valueOf()).toEqual([
            { member: 'a', score: 1 },
            { member: 'b', score: 2 }
        ]);
    });

    test('add creates a member with a score and keeps the TTL', async () => {
        await items({ op: 'add', member: 'c', score: 3 }).expect(200);
        expect(await valueOf()).toHaveLength(3);
        expect(await getKeyTTL(KEY, env())).toBeGreaterThan(0);
    });

    test('remove deletes a member and keeps the TTL', async () => {
        await items({ op: 'remove', member: 'a' }).expect(200);
        expect(await valueOf()).toEqual([{ member: 'b', score: 2 }]);
        expect(await getKeyTTL(KEY, env())).toBeGreaterThan(0);
    });

    test('removing the last member deletes the Key', async () => {
        await items({ op: 'remove', member: 'a' }).expect(200);
        await items({ op: 'remove', member: 'b' }).expect(200);
        expect(await keyExists(KEY, env())).toBe(false);
    });

    test('rejects a missing member or a non-numeric score', async () => {
        await items({ op: 'add', score: 1 }).expect(400);
        await items({ op: 'add', member: 'c', score: 'x' }).expect(400);
        await items({ op: 'set', member: 'a' }).expect(400);
    });
});
