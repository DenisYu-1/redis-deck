/**
 * @jest-environment node
 */
// Seam A: the Embedding API. A host passes its zod and a plain Connection
// lookup, then calls run() with no gate (ADR 0007).
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { z } = require('zod');
const { createEmbed } = require('../../embed');
const { setConnectionLookup } = require('../../services/connectionLookup');
const { run: redis } = require('../../services/keyStore');
const { getHistory } = require('../../services/workflows');
const { dropClient } = require('../../services/redisClient');

const ROOT = path.join(__dirname, '..', '..');
const DB = (parseInt(process.env.JEST_WORKER_ID || '1') - 1) % 16;
const base = {
    host: process.env.REDIS_TEST_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_TEST_PORT || '6379'),
    username: process.env.REDIS_TEST_USER || undefined,
    password: process.env.REDIS_TEST_PASSWORD || undefined,
    tls: process.env.REDIS_TEST_TLS === 'true',
    cluster: process.env.REDIS_TEST_CLUSTER === 'true',
    db: DB,
    tier: 'local',
    readOnly: false
};
const CONNECTIONS = {
    plain: base,
    locked: { ...base, readOnly: true },
    // Nothing listens here; the config values must not leak into errors.
    unreachable: {
        host: '127.0.0.1',
        port: 6399,
        username: 'embed-user',
        password: 'embed-secret-pw',
        tls: false,
        cluster: true,
        tier: 'production',
        readOnly: false
    }
};

const { tools, connectionOf } = createEmbed({
    z,
    getConnection: (id) => CONNECTIONS[id]
});
const tool = (name) => tools.find((t) => t.name === name);
const call = (name, args) => tool(name).run({ connectionId: 'plain', ...args });
const K = 'test:embed:';

const cleanup = async () => {
    const { keys } = await call('redis_scan_keys', {
        pattern: `${K}*`,
        count: 500
    });
    for (const key of keys) await redis('plain', ['DEL', key]);
};

describe('Embedding API', () => {
    beforeEach(cleanup);
    afterAll(async () => {
        await cleanup();
        // Back to Redis Deck's SQLite lookup for the suite teardown.
        setConnectionLookup((id) =>
            require('../../services/database').findConnectionConfig(id)
        );
    });

    test('lists the Key and INFO tools with a Level each', () => {
        expect(
            tools
                .map((t) => [t.name, t.level])
                .sort((a, b) => a[0].localeCompare(b[0]))
        ).toEqual([
            ['redis_delete_key', 'destructive'],
            ['redis_get_info', 'read'],
            ['redis_get_key', 'read'],
            ['redis_remove_ttl', 'write'],
            ['redis_rename_key', 'destructive'],
            ['redis_scan_keys', 'browse'],
            ['redis_set_hash_field', 'write'],
            ['redis_set_key', 'write'],
            ['redis_set_ttl', 'write'],
            ['redis_zadd', 'write']
        ]);
        for (const t of tools) {
            expect(Object.keys(t).sort()).toEqual([
                'description',
                'inputSchema',
                'level',
                'name',
                'run'
            ]);
        }
    });

    test('snapshot of names, Levels and input JSON Schemas', () => {
        expect(
            tools.map((t) => ({
                name: t.name,
                level: t.level,
                input: z.toJSONSchema(z.object(t.inputSchema), { io: 'input' })
            }))
        ).toMatchSnapshot();
    });

    test('input schemas are built with the host zod', () => {
        const shape = tool('redis_get_key').inputSchema;
        expect(shape.key).toBeInstanceOf(z.ZodType);
        expect(z.object(shape).safeParse({ connectionId: 'x' }).success).toBe(
            false
        );
    });

    test('descriptions name only exported tools, with the redis_ prefix', () => {
        const texts = tools.flatMap((t) => [
            t.description,
            ...Object.values(t.inputSchema)
                .map((field) => field.description)
                .filter(Boolean)
        ]);
        for (const text of texts) {
            expect(text).not.toMatch(
                /\b(list_connections|scan_keys|get_key|get_info)\b/
            );
        }
        expect(tool('redis_get_key').inputSchema.connectionId.description).toBe(
            'Connection id'
        );
    });

    (base.cluster ? test.skip : test)(
        'a changed password is used by the next call',
        async () => {
            const user = 'test-embed-acl';
            const acl = (...args) => redis('plain', ['ACL', ...args]);
            await acl('SETUSER', user, 'on', '>first-pw', '~*', '&*', '+@all');
            await redis('plain', ['SET', `${K}acl`, 'v']);
            // Scans go through the persistent client, which keeps its creds.
            const scan = () =>
                tool('redis_scan_keys').run({
                    connectionId: 'acl',
                    pattern: `${K}acl`,
                    count: 500
                });
            const found = { keys: [`${K}acl`], truncated: false };
            try {
                CONNECTIONS.acl = {
                    ...base,
                    username: user,
                    password: 'first-pw'
                };
                expect(await scan()).toEqual(found);

                await acl('SETUSER', user, 'resetpass', '>second-pw');
                CONNECTIONS.acl = { ...CONNECTIONS.acl, password: 'second-pw' };
                expect(await scan()).toEqual(found);

                // A client still open with the second password would pass.
                CONNECTIONS.acl = { ...CONNECTIONS.acl, password: 'first-pw' };
                await expect(scan()).rejects.toThrow('WRONGPASS');
            } finally {
                await dropClient('acl');
                delete CONNECTIONS.acl;
                await acl('DELUSER', user);
            }
        }
    );

    test('connectionOf returns the connectionId argument', () => {
        expect(connectionOf({ connectionId: 'plain', key: 'k' })).toBe('plain');
    });

    describe('every tool runs against a plain Connection', () => {
        test('set_key, get_key and scan_keys', async () => {
            expect(
                await call('redis_set_key', {
                    key: `${K}s`,
                    type: 'string',
                    value: 'hello',
                    ttl: 0
                })
            ).toEqual({ key: `${K}s`, type: 'string', written: true });

            expect(await call('redis_get_key', { key: `${K}s` })).toEqual({
                key: `${K}s`,
                type: 'string',
                ttl: -1,
                size: expect.objectContaining({ length: 5 }),
                value: 'hello',
                truncated: false
            });

            expect(
                await call('redis_scan_keys', { pattern: `${K}*`, count: 10 })
            ).toEqual({ keys: [`${K}s`], truncated: false });
        });

        test('set_ttl and remove_ttl', async () => {
            await redis('plain', ['SET', `${K}t`, 'v']);

            expect(
                await call('redis_set_ttl', { key: `${K}t`, seconds: 100 })
            ).toEqual({ key: `${K}t`, ttl: 100, applied: true });
            expect(await call('redis_remove_ttl', { key: `${K}t` })).toEqual({
                key: `${K}t`,
                removed: true
            });
            expect((await call('redis_get_key', { key: `${K}t` })).ttl).toBe(
                -1
            );
        });

        test('zadd and set_hash_field', async () => {
            expect(
                await call('redis_zadd', {
                    key: `${K}z`,
                    members: [{ member: 'a', score: 1 }]
                })
            ).toEqual({ key: `${K}z`, added: 1 });
            expect(
                await call('redis_set_hash_field', {
                    key: `${K}h`,
                    field: 'f',
                    value: 'v'
                })
            ).toEqual({ key: `${K}h`, field: 'f', written: true });
            expect(
                (await call('redis_get_key', { key: `${K}h` })).value
            ).toEqual({ f: 'v' });
        });

        test('rename_key and delete_key', async () => {
            await redis('plain', ['SET', `${K}a`, 'v']);

            expect(
                await call('redis_rename_key', {
                    key: `${K}a`,
                    newKey: `${K}b`
                })
            ).toEqual({ key: `${K}a`, newKey: `${K}b`, renamed: true });
            expect(await call('redis_delete_key', { key: `${K}b` })).toEqual({
                key: `${K}b`,
                deleted: true
            });
            expect(await call('redis_delete_key', { key: `${K}b` })).toEqual({
                key: `${K}b`,
                deleted: false
            });
        });

        test('get_info, whole and one section', async () => {
            const all = await call('redis_get_info', {});
            expect(all.server.redis_version).toMatch(/^\d+\.\d+/);

            const memory = await call('redis_get_info', { section: 'memory' });
            expect(Object.keys(memory)).toEqual(['memory']);
        });
    });

    test('cuts long strings and big collections, with truncated: true', async () => {
        await redis('plain', ['SET', `${K}big`, 'x'.repeat(5000)]);
        const items = Array.from({ length: 150 }, (_, i) => `m${i}`);
        await redis('plain', ['RPUSH', `${K}list`, ...items]);

        const big = await call('redis_get_key', { key: `${K}big` });
        expect(big.value).toHaveLength(4096);
        expect(big.truncated).toBe(true);

        const list = await call('redis_get_key', { key: `${K}list` });
        expect(list.value).toHaveLength(100);
        expect(list.truncated).toBe(true);
        expect(JSON.parse(JSON.stringify(list))).toEqual(list);
    });

    test.each([
        ['redis_set_key', { type: 'string', value: 'v', ttl: 0 }],
        ['redis_delete_key', {}]
    ])('%s on a Read-only connection throws', async (name, args) => {
        await redis('plain', ['SET', `${K}ro`, 'kept']);

        await expect(
            tool(name).run({ connectionId: 'locked', key: `${K}ro`, ...args })
        ).rejects.toThrow("Connection 'locked' is read-only");
        expect((await call('redis_get_key', { key: `${K}ro` })).value).toBe(
            'kept'
        );
    });

    test('reads still run on a Read-only connection', async () => {
        await redis('plain', ['SET', `${K}ro`, 'kept']);

        const data = await tool('redis_get_key').run({
            connectionId: 'locked',
            key: `${K}ro`
        });
        expect(data.value).toBe('kept');
    });

    test('an unknown Connection id throws naming only the id', async () => {
        await expect(
            tool('redis_get_key').run({ connectionId: 'nope', key: 'k' })
        ).rejects.toThrow("Connection 'nope' not found");
    });

    test.each([
        ['redis_get_info', {}],
        ['redis_get_key', { key: 'k' }]
    ])('%s errors are scrubbed of Connection config', async (name, args) => {
        const error = await tool(name)
            .run({ connectionId: 'unreachable', ...args })
            .then(
                () => null,
                (e) => e
            );

        expect(error).toBeInstanceOf(Error);
        for (const secret of [
            '127.0.0.1',
            '6399',
            'embed-user',
            'embed-secret-pw'
        ]) {
            expect(error.message).not.toContain(secret);
        }
    });

    test('importing the entry loads neither better-sqlite3 nor its own zod', () => {
        const out = execFileSync(
            process.execPath,
            [
                '-e',
                `require('./embed');
                const loaded = Object.keys(require.cache);
                console.log(JSON.stringify({
                    sqlite: loaded.some((f) => f.includes('better-sqlite3') || f.endsWith('services/database.js')),
                    zod: loaded.some((f) => f.includes('node_modules/zod/'))
                }));`
            ],
            { cwd: ROOT, encoding: 'utf8' }
        );
        expect(JSON.parse(out)).toEqual({ sqlite: false, zod: false });
    });

    test.each([
        [undefined, 'redis-cli'],
        ['/opt/own/redis-cli', '/opt/own/redis-cli']
    ])('redis-cli path %s ignores REDIS_CLI_PATH', (option, expected) => {
        const out = execFileSync(
            process.execPath,
            [
                '-e',
                `require('./embed').createEmbed({
                        z: require('zod').z,
                        getConnection: () => undefined,
                        redisCliPath: ${JSON.stringify(option)}
                    });
                    console.log(require('./services/connectionLookup').redisCliPath());`
            ],
            {
                cwd: ROOT,
                encoding: 'utf8',
                env: { ...process.env, REDIS_CLI_PATH: '/from/env' }
            }
        );
        expect(out.trim()).toBe(expected);
    });

    describe('Workflows from a plugins folder', () => {
        // One Plugin in the External Plugin layout.
        const pluginsDir = fs.mkdtempSync(
            path.join(os.tmpdir(), 'embed-plugins-')
        );
        fs.writeFileSync(
            path.join(pluginsDir, 'config.json'),
            JSON.stringify({
                plugins: [
                    {
                        id: 'host',
                        name: 'Host',
                        actions: [
                            {
                                id: 'mark',
                                title: 'Mark',
                                desc: 'Sets a marker Key',
                                writes: true,
                                inputs: [
                                    {
                                        name: 'name',
                                        label: 'Name',
                                        type: 'text',
                                        required: true
                                    }
                                ]
                            }
                        ]
                    }
                ]
            })
        );
        fs.mkdirSync(path.join(pluginsDir, 'host'));
        fs.writeFileSync(
            path.join(pluginsDir, 'host', 'mark.js'),
            `module.exports = {
                async plan(inputs, ctx) {
                    return { text: 'Would mark ' + inputs.name + ' on ' + ctx.tier };
                },
                async run(inputs, ctx) {
                    await ctx.exec('SET ${K}' + inputs.name + ' marked');
                    return { text: 'Marked ' + inputs.name };
                }
            };`
        );
        const embed = createEmbed({
            z,
            getConnection: (id) => CONNECTIONS[id],
            pluginsDir
        });
        const wf = (name) => embed.tools.find((t) => t.name === name);
        const WORKFLOW_TOOLS = [
            'redis_list_workflows',
            'redis_plan_workflow',
            'redis_run_workflow'
        ];

        afterAll(() => fs.rmSync(pluginsDir, { recursive: true, force: true }));

        test('adds the three Workflow tools with their Levels', () => {
            expect(
                embed.tools
                    .filter((t) => WORKFLOW_TOOLS.includes(t.name))
                    .map((t) => [t.name, t.level])
            ).toEqual([
                ['redis_list_workflows', 'browse'],
                ['redis_plan_workflow', 'read'],
                ['redis_run_workflow', 'destructive']
            ]);
        });

        test('no Workflow tool without a plugins folder', () => {
            expect(
                tools.filter((t) => WORKFLOW_TOOLS.includes(t.name))
            ).toEqual([]);
        });

        test('snapshot of the Workflow tools', () => {
            expect(
                embed.tools
                    .filter((t) => WORKFLOW_TOOLS.includes(t.name))
                    .map((t) => ({
                        name: t.name,
                        level: t.level,
                        input: z.toJSONSchema(z.object(t.inputSchema), {
                            io: 'input'
                        })
                    }))
            ).toMatchSnapshot();
        });

        test('lists only the Plugins in the folder', async () => {
            expect(await wf('redis_list_workflows').run({})).toEqual({
                workflows: [
                    {
                        fullId: 'host.mark',
                        plugin: 'Host',
                        title: 'Mark',
                        description: 'Sets a marker Key',
                        writes: true,
                        inputs: [
                            {
                                name: 'name',
                                label: 'Name',
                                type: 'text',
                                required: true
                            }
                        ]
                    }
                ]
            });
        });

        test('plans and runs, recording nothing in the run history', async () => {
            const args = {
                connectionId: 'plain',
                fullId: 'host.mark',
                inputs: { name: 'wf' }
            };

            expect(await wf('redis_plan_workflow').run(args)).toEqual({
                inputs: { name: 'wf' },
                text: 'Would mark wf on local'
            });
            expect(await wf('redis_run_workflow').run(args)).toEqual({
                inputs: { name: 'wf' },
                text: 'Marked wf'
            });
            expect((await call('redis_get_key', { key: `${K}wf` })).value).toBe(
                'marked'
            );
            expect(getHistory('host.mark')).toEqual([]);
        });

        test.each([
            ['missing', undefined],
            ['unknown', 'bogus']
        ])('a %s Tier is local', async (_, tier) => {
            CONNECTIONS.untiered = { ...base, tier };
            try {
                const { text } = await wf('redis_plan_workflow').run({
                    connectionId: 'untiered',
                    fullId: 'host.mark',
                    inputs: { name: 'wf' }
                });
                expect(text).toBe('Would mark wf on local');
            } finally {
                delete CONNECTIONS.untiered;
            }
        });

        test('descriptions name the redis_ tools', () => {
            expect(wf('redis_list_workflows').description).toBe(
                'List the Workflows (prepared plan/run actions) with their inputs. Use the fullId with redis_plan_workflow and redis_run_workflow.'
            );
            expect(
                wf('redis_plan_workflow').inputSchema.fullId.description
            ).toBe('Workflow fullId from redis_list_workflows');
            for (const t of embed.tools) {
                expect(t.description).not.toMatch(
                    /\b(list_workflows|plan_workflow|run_workflow)\b/
                );
            }
        });

        test('a demo Workflow is unknown on the embed path', async () => {
            await expect(
                wf('redis_plan_workflow').run({
                    connectionId: 'plain',
                    fullId: 'examples.count-keys',
                    inputs: {}
                })
            ).rejects.toThrow("Unknown Workflow 'examples.count-keys'");
        });

        test('a failed run throws a scrubbed error', async () => {
            const error = await wf('redis_run_workflow')
                .run({
                    connectionId: 'unreachable',
                    fullId: 'host.mark',
                    inputs: { name: 'x' }
                })
                .then(
                    () => null,
                    (e) => e
                );

            expect(error).toBeInstanceOf(Error);
            for (const secret of [
                '127.0.0.1',
                '6399',
                'embed-user',
                'embed-secret-pw'
            ]) {
                expect(error.message).not.toContain(secret);
            }
        });

        test('listing and planning load no better-sqlite3', () => {
            const out = execFileSync(
                process.execPath,
                [
                    '-e',
                    `const embed = require('./embed').createEmbed({
                        z: require('zod').z,
                        getConnection: () => undefined,
                        pluginsDir: ${JSON.stringify(pluginsDir)}
                    });
                    embed.tools.find((t) => t.name === 'redis_list_workflows').run({}).then((r) => {
                        const loaded = Object.keys(require.cache);
                        console.log(JSON.stringify({
                            listed: r.workflows.length,
                            sqlite: loaded.some((f) => f.includes('better-sqlite3') || f.endsWith('services/database.js'))
                        }));
                    });`
                ],
                { cwd: ROOT, encoding: 'utf8' }
            );
            expect(JSON.parse(out)).toEqual({ listed: 1, sqlite: false });
        });
    });

    describe('with a redis-cli bundled for this platform', () => {
        const dir = path.join(
            ROOT,
            'redis-cli',
            `${process.platform}-${process.arch}`
        );
        const bundled = path.join(dir, 'redis-cli');
        beforeAll(() => {
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(bundled, '');
        });
        afterAll(() =>
            fs.rmSync(path.join(ROOT, 'redis-cli'), {
                recursive: true,
                force: true
            })
        );

        test.each([
            [undefined, bundled],
            ['/opt/own/redis-cli', '/opt/own/redis-cli']
        ])('redis-cli path %s', (option, expected) => {
            const out = execFileSync(
                process.execPath,
                [
                    '-e',
                    `require('./embed').createEmbed({
                        z: require('zod').z,
                        getConnection: () => undefined,
                        redisCliPath: ${JSON.stringify(option)}
                    });
                    console.log(require('./services/connectionLookup').redisCliPath());`
                ],
                { cwd: ROOT, encoding: 'utf8' }
            );
            expect(out.trim()).toBe(expected);
        });
    });
});
