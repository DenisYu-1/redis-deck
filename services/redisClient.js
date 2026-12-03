const { createClient } = require('redis');
const { connectionConfig, configFingerprint } = require('./connectionLookup');

// Persistent node-redis clients, one per saved connection, lazily opened and
// reused. Used only for hot loops (SCAN) where spawning a redis-cli process per
// call is the bottleneck. Everything else still goes through services/redis.js.
// A client is keyed by Connection id plus the fingerprint of its config: a
// changed config opens a new client and closes the old one.
// ponytail: no pool, no eviction — a handful of long-lived sockets for a UI tool.
const clients = new Map(); // connectionId -> { fingerprint, connecting: Promise<RedisClient> }

function makeClient(cfg) {
    // Retry only a connection that has worked: a first connect that fails must
    // reject, or every caller of getClient waits for ever.
    let wasReady = false;
    const client = createClient({
        username: cfg.username || undefined,
        password: cfg.password || undefined,
        database: cfg.db || undefined,
        socket: {
            host: cfg.host,
            port: Number(cfg.port),
            tls: cfg.tls ? true : undefined,
            rejectUnauthorized: cfg.tls ? cfg.verifyTls !== false : undefined, // mirrors redis-cli --insecure when verify is off
            connectTimeout: 10000,
            // false = give up; connect() then rejects with the socket error
            reconnectStrategy: (retries) =>
                wasReady ? Math.min(retries * 200, 2000) : false
        }
    });
    client.on('ready', () => {
        wasReady = true;
    });
    client.on('error', (err) =>
        console.error(`redis client error:`, err.message)
    );
    return client;
}

async function getClient(connectionId) {
    const cfg = connectionConfig(connectionId);
    const fingerprint = configFingerprint(cfg);
    const existing = clients.get(connectionId);
    if (existing?.fingerprint === fingerprint) {
        try {
            const client = await existing.connecting;
            if (client.isOpen) {
                return client;
            }
        } catch {
            // fell over while connecting last time — rebuild below
        }
    }
    if (clients.get(connectionId) !== existing) {
        return getClient(connectionId); // another call rebuilt it meanwhile
    }

    const client = makeClient(cfg);
    const connecting = client.connect().then(() => {
        // Don't let an idle client socket keep the process (or a test run) alive.
        if (typeof client.unref === 'function') {
            client.unref();
        }
        return client;
    });
    clients.set(connectionId, { fingerprint, connecting });
    // A client of a stale config is closed alongside.
    const closing = existing && closeEntry(existing);

    try {
        return await connecting;
    } catch (err) {
        if (clients.get(connectionId)?.connecting === connecting) {
            clients.delete(connectionId);
        }
        throw err;
    } finally {
        await closing;
    }
}

async function closeEntry({ connecting }) {
    try {
        const client = await connecting;
        if (client.isOpen) {
            await client.close();
        }
    } catch {
        // never connected or already gone
    }
}

// Close and forget a connection's cached client (config changed or deleted).
async function dropClient(connectionId) {
    const existing = clients.get(connectionId);
    clients.delete(connectionId);
    if (existing) {
        await closeEntry(existing);
    }
}

module.exports = { getClient, dropClient };
