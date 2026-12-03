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

// Check-then-write in one server-side step, so nothing can change the Key
// between the check and the writes (works on a cluster: one Key, one Node).
// KEYS[1] = the Key; ARGV[1] = check argv (JSON), ARGV[2] = expected reply
// ('' = expect a nil reply), ARGV[3] = commands (JSON). Returns 0 on mismatch.
const GUARDED = `
local got = redis.call(unpack(cjson.decode(ARGV[1])))
if got == false then
    if ARGV[2] ~= '' then return 0 end
elseif tostring(got) ~= ARGV[2] then
    return 0
end
for _, c in ipairs(cjson.decode(ARGV[3])) do redis.call(unpack(c)) end
return 1`;

async function runGuarded(connectionId, plan, node) {
    const { expect: check, commands } = plan;
    const ok = await execArgv(
        [
            'EVAL',
            GUARDED,
            1,
            commands[0][1],
            JSON.stringify(check.argv.map(String)),
            check.equals === null ? '' : String(check.equals),
            JSON.stringify(commands.map((c) => c.map(String)))
        ],
        connectionId,
        node
    );
    if (ok !== 1) {
        throw itemError(check.message, 409, check.code);
    }
}

async function runPlan(connectionId, plan, node) {
    if (plan.expect) {
        return runGuarded(connectionId, plan, node);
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

module.exports = { applyItemOp, runPlan };
