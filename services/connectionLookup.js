// The one place the tool path gets a Connection's config and the redis-cli
// path from. Redis Deck's app looks Connections up in its SQLite store; an
// embedding host plugs in its own function. A Connection config:
// { host, port, username?, password?, tls, verifyTls?, cluster, db?, tier, readOnly }

// Required lazily: a host that plugs in its own lookup never opens SQLite.
const sqliteLookup = (id) => require('./database').findConnectionConfig(id);

let lookup = sqliteLookup;
// Redis Deck's start-up sets it from REDIS_CLI_PATH; the Embedding API from
// its option. Never read from the environment here.
let cliPath = 'redis-cli';

const TIERS = ['local', 'staging', 'production'];

function normalizeTier(tier) {
    return TIERS.includes(tier) ? tier : 'local';
}

function setConnectionLookup(fn) {
    const previous = lookup;
    lookup = fn;
    return previous;
}

// -> the Connection's config, or undefined when there is no such Connection.
// A missing or unknown Tier is local.
function findConnection(id) {
    const config = lookup(id);
    return config ? { ...config, tier: normalizeTier(config.tier) } : undefined;
}

function connectionConfig(id) {
    const config = findConnection(id);
    if (!config) {
        throw new Error(`Connection '${id}' not found`);
    }
    return config;
}

// What a client or a cached topology was made with: a change means a new one.
function configFingerprint(c) {
    return JSON.stringify([
        c.host,
        c.port,
        c.username,
        c.password,
        Boolean(c.tls),
        c.verifyTls !== false,
        Boolean(c.cluster),
        c.db ?? 0
    ]);
}

function setRedisCliPath(path) {
    cliPath = path || 'redis-cli';
}

function redisCliPath() {
    return cliPath;
}

module.exports = {
    normalizeTier,
    setConnectionLookup,
    findConnection,
    connectionConfig,
    configFingerprint,
    setRedisCliPath,
    redisCliPath
};
