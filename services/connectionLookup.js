// The one place the tool path gets a Connection's config and the redis-cli
// path from. Redis Deck's app looks Connections up in its SQLite store; an
// embedding host plugs in its own function. A Connection config:
// { host, port, username?, password?, tls, verifyTls?, cluster, db?, tier, readOnly }

// Required lazily: a host that plugs in its own lookup never opens SQLite.
const sqliteLookup = (id) => require('./database').findConnectionConfig(id);

let lookup = sqliteLookup;
// Read from the environment once, at load, for Redis Deck's own scripts;
// start-up and the Embedding API set it explicitly.
let cliPath = process.env.REDIS_CLI_PATH || 'redis-cli';

// -> the lookup it replaces.
function setConnectionLookup(fn) {
    const previous = lookup;
    lookup = fn;
    return previous;
}

// -> the Connection's config, or undefined when there is no such Connection.
function findConnection(id) {
    return lookup(id) ?? undefined;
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
    setConnectionLookup,
    findConnection,
    connectionConfig,
    configFingerprint,
    setRedisCliPath,
    redisCliPath
};
