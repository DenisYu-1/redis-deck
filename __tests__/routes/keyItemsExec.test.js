const { execRedisCommand } = require('../../services/redis');
const { runPlan } = require('../../services/items');
const { deleteTestKeys } = require('../helpers/testHelpers');

const env = () => global.TEST_CONNECTION_ID;
const KEY = 'test:itemexec:list';

beforeEach(async () => {
    await deleteTestKeys('test:itemexec:*', env());
    await execRedisCommand(`RPUSH ${KEY} a b`, env());
});
afterEach(() => deleteTestKeys('test:itemexec:*', env()));

describe('Item plan runner', () => {
    test('a command that fails inside EXEC is reported as an error', async () => {
        await expect(
            runPlan(env(), {
                commands: [
                    ['LSET', KEY, 0, 'x'],
                    ['LSET', KEY, 99, 'y']
                ]
            })
        ).rejects.toMatchObject({ status: 400, code: 'REDIS_ERROR' });
    });

    test('a stale check and its writes are one atomic step', async () => {
        await expect(
            runPlan(env(), {
                commands: [
                    ['LSET', KEY, 0, 'x'],
                    ['LSET', KEY, 1, 'y']
                ],
                expect: { argv: ['LINDEX', KEY, 0], equals: 'nope' }
            })
        ).rejects.toMatchObject({ status: 409 });
        const { result } = await require('../../services/keyStore').run(env(), [
            'LRANGE',
            KEY,
            0,
            -1
        ]);
        expect(String(result)).toContain('a');
    });
});
