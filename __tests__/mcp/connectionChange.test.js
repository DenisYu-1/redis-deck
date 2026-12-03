/**
 * @jest-environment node
 */
// Seam B: an edit to a saved Connection applies to the next MCP tool call.
const { connectMcp } = require('../helpers/mcpClient');
const { db } = require('../../services/database');
const { dropClient } = require('../../services/redisClient');
const {
    addGuardedConnection,
    removeConnections
} = require('../helpers/guardedConnections');
const { createTestKey, deleteTestKeys } = require('../helpers/testHelpers');

const CONN = global.TEST_CONNECTION_ID;
const ID = 'test-mcp-moved';
const KEY = 'test:mcpmoved:key';
const standalone = process.env.REDIS_TEST_CLUSTER !== 'true';

(standalone ? test : test.skip)(
    'a changed Connection config is used by the next call',
    async () => {
        addGuardedConnection(ID, {});
        await createTestKey(KEY, 'v', CONN);
        const mcp = await connectMcp();
        const scan = async () =>
            (
                await mcp.call('scan_keys', {
                    connectionId: ID,
                    pattern: KEY,
                    count: 500
                })
            ).data;
        try {
            expect(await scan()).toEqual({ keys: [KEY], truncated: false });

            const { db: base } = db
                .prepare('SELECT db FROM connections WHERE id = ?')
                .get(ID);
            db.prepare('UPDATE connections SET db = ? WHERE id = ?').run(
                (base + 1) % 16,
                ID
            );

            expect(await scan()).toEqual({ keys: [], truncated: false });
        } finally {
            await mcp.close();
            await dropClient(ID);
            removeConnections(ID);
            await deleteTestKeys('test:mcpmoved:*', CONN);
        }
    }
);
