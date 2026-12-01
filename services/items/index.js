// Per-Item writes (POST /keys/:key/items). The Key's type picks a handler from
// HANDLERS; a handler only builds the commands. Running them, MOVED retry, the
// MULTI wrapper and the stale-value check live here. Item ops never touch TTL.
const { execArgv, execArgvBatch } = require('../redis');
const keyStore = require('../keyStore');
const { itemError } = require('./errors');

const HANDLERS = {
    hash: require('./hash'),
    list: require('./list'),
    set: require('./set'),
    zset: require('./zset')
};
const OPS = ['set', 'add', 'remove'];

async function runPlan(connectionId, plan, node) {
    if (plan.expect) {
        const actual = await execArgv(plan.expect.argv, connectionId, node);
        if (actual !== plan.expect.equals) {
            throw itemError('List changed, reload and try again', 409, 'STALE');
        }
    }
    if (plan.commands.length === 1) {
        await execArgv(plan.commands[0], connectionId, node);
        return;
    }
    // One stdin session = one MULTI on the owning Node.
    const replies = await execArgvBatch(
        [['MULTI'], ...plan.commands, ['EXEC']],
        connectionId,
        node
    );
    const failed = replies.find((r) => r.error);
    if (failed) {
        throw itemError(String(failed.error), 400, 'REDIS_ERROR');
    }
}

// -> the Key's type. Throws itemError (400/404/409) or a Redis error.
async function applyItemOp(connectionId, key, op, body = {}) {
    if (!OPS.includes(op)) {
        throw itemError(`Unknown op "${op}"`);
    }
    const { result, node } = await keyStore.run(connectionId, ['TYPE', key]);
    const type = String(result).trim();
    if (type === 'none') {
        throw itemError('Key not found', 404, 'KEY_NOT_FOUND');
    }
    const handler = HANDLERS[type];
    if (!handler) {
        throw itemError(`Cannot edit items of a ${type} key`, 400, 'BAD_TYPE');
    }
    await runPlan(connectionId, handler[op](key, body), node);
    return type;
}

module.exports = { applyItemOp };
