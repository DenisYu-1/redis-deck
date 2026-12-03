// The Embedding API (`redis-deck/embed`, ADR 0007): Redis Deck's Key and INFO
// tools for a host that owns its Connections and its permissions. run() does
// the Redis work, refuses writes on a Read-only connection and throws errors
// scrubbed of Connection config; nothing else. Reads no environment variable
// and never loads SQLite or its own zod. One instance per process: it sets
// the process-wide Connection lookup and redis-cli path.
const fs = require('fs');
const path = require('path');
const {
    setConnectionLookup,
    setRedisCliPath
} = require('./services/connectionLookup');
const { safeMessage } = require('./services/mcp/errors');
const { buildTool } = require('./services/mcp/tools/shared');
const readTools = require('./services/mcp/tools/read');
const writeTools = require('./services/mcp/tools/write');
const { workflowTools } = require('./services/mcp/tools/workflows');
const { folderRegistry } = require('./services/workflows');

const PREFIX = 'redis_';
const KEY_TOOLS = new Set([
    'scan_keys',
    'get_key',
    'get_info',
    'set_key',
    'set_ttl',
    'remove_ttl',
    'zadd',
    'set_hash_field',
    'delete_key',
    'rename_key'
]);

// What a tool's run needs from its caller; Redis Deck's own server passes more.
const ctx = { clock: Date.now };

// Descriptions as a host sees them: list_connections is not exported (the host
// lists its own Connections) and the other tools carry the prefix.
function forHost(text, names) {
    return text
        .replace(' from list_connections', '')
        .replace(/\b[a-z]+(?:_[a-z]+)+\b/g, (word) =>
            names.has(word) ? PREFIX + word : word
        );
}

function lend(def, z, names) {
    const tool = buildTool(def, z);
    const inputSchema = Object.fromEntries(
        Object.entries(tool.inputSchema).map(([field, schema]) => [
            field,
            schema.description
                ? schema.describe(forHost(schema.description, names))
                : schema
        ])
    );
    return {
        name: PREFIX + def.name,
        description: forHost(def.description, names),
        level: def.level,
        inputSchema,
        run: async (args) => {
            try {
                return await tool.run(args, ctx);
            } catch (error) {
                throw new Error(safeMessage(error, args.connectionId));
            }
        }
    };
}

// Runs from a host stay out of Redis Deck's run history: the host logs them.
const recordNothing = () => {};

// The release tarball ships redis-cli/<platform>-<arch>/redis-cli; a platform
// with none (Windows, a git checkout) uses redis-cli on PATH.
function bundledRedisCli() {
    const bin = path.join(
        __dirname,
        'redis-cli',
        `${process.platform}-${process.arch}`,
        'redis-cli'
    );
    return fs.existsSync(bin) ? bin : undefined;
}

// getConnection(id) -> { host, port, username?, password?, tls, verifyTls?,
// cluster, db?, tier, readOnly } | undefined; called on every tool call.
// pluginsDir: a folder in the External Plugin layout; without it there are no
// Workflow tools, so no plugin code runs in the host.
function createEmbed({ z, getConnection, redisCliPath, pluginsDir }) {
    setConnectionLookup(getConnection);
    setRedisCliPath(redisCliPath || bundledRedisCli());
    const workflows = pluginsDir
        ? workflowTools({
              registry: folderRegistry(pluginsDir),
              record: recordNothing
          })
        : [];
    const defs = [...readTools, ...writeTools]
        .filter((def) => KEY_TOOLS.has(def.name))
        .concat(workflows);
    const names = new Set(defs.map((def) => def.name));
    return {
        tools: defs.map((def) => lend(def, z, names)),
        connectionOf: (args) => args.connectionId
    };
}

module.exports = { createEmbed };
