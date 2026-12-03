/**
 * @jest-environment node
 */
// A host may change a Connection's config at any time: the next call must use
// the new config, never a client opened with the old one.
const { getConnectionConfig } = require('../../services/database');
const { setConnectionLookup } = require('../../services/connectionLookup');
const { scanClusterNodes } = require('../../services/redis');
const { getClient, dropClient } = require('../../services/redisClient');

const ID = 'test-lookup';
const KEY = 'test:lookup:key';
const standalone = process.env.REDIS_TEST_CLUSTER !== 'true';

(standalone ? test : test.skip)(
    'a changed Connection config is used by the next call',
    async () => {
        const base = getConnectionConfig(global.TEST_CONNECTION_ID);
        let config = { ...base, tier: 'local', readOnly: false };
        const previous = setConnectionLookup((id) =>
            id === ID ? config : undefined
        );
        try {
            const first = await getClient(ID);
            await first.set(KEY, '1');
            const before = await scanClusterNodes(KEY, ['0'], 1000, ID);
            expect(before.keys).toEqual([KEY]);

            config = { ...config, db: (base.db + 1) % 16 };
            const after = await scanClusterNodes(KEY, ['0'], 1000, ID);

            expect(after.keys).toEqual([]);
            expect(first.isOpen).toBe(false);
            config = { ...base, tier: 'local', readOnly: false };
            await (await getClient(ID)).del(KEY);
        } finally {
            await dropClient(ID);
            setConnectionLookup(previous);
        }
    }
);
