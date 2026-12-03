/**
 * @jest-environment node
 */
// A tool's run does the Redis work only (ADR 0007): AI access and hidden
// fields are applied by Redis Deck's wrapper, not by run.
const { db } = require('../../services/database');
const { setAiAccess } = require('../../services/aiAccess');
const { run } = require('../../services/keyStore');
const { deleteTestKeys } = require('../helpers/testHelpers');
const tools = require('../../services/mcp/tools');

const CONN = global.TEST_CONNECTION_ID;
const tool = (name) => tools.find((t) => t.name === name);
const ctx = { clock: Date.now };

describe('tool run without the AI access wrapper', () => {
    beforeEach(() => deleteTestKeys('test:mcp:run:*', CONN));
    afterEach(async () => {
        db.prepare('DELETE FROM ai_access WHERE connection_id = ?').run(CONN);
        await deleteTestKeys('test:mcp:run:*', CONN);
    });

    test('list_connections returns a Connection with "See keys" off', async () => {
        setAiAccess(CONN, { keys: false });

        const { connections } = await tool('list_connections').run({}, ctx);

        expect(connections.map((c) => c.id)).toContain(CONN);
    });

    test('get_key returns the value with "See values" off', async () => {
        await run(CONN, ['SET', 'test:mcp:run:v', 'plain']);
        setAiAccess(CONN, { values: false });

        const data = await tool('get_key').run(
            { connectionId: CONN, key: 'test:mcp:run:v' },
            ctx
        );

        expect(data).toMatchObject({ value: 'plain', truncated: false });
    });

    test('get_key leaves hidden fields alone', async () => {
        await run(CONN, ['HSET', 'test:mcp:run:h', 'password', 'p1']);

        const data = await tool('get_key').run(
            { connectionId: CONN, key: 'test:mcp:run:h' },
            ctx
        );

        expect(data.value).toEqual({ password: 'p1' });
    });

    test('get_key still cuts a long string', async () => {
        await run(CONN, ['SET', 'test:mcp:run:big', 'x'.repeat(5000)]);

        const data = await tool('get_key').run(
            { connectionId: CONN, key: 'test:mcp:run:big' },
            ctx
        );

        expect(data.value).toHaveLength(4096);
        expect(data.truncated).toBe(true);
    });
});
