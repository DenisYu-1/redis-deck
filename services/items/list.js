// List Item handler. LSET/LREM address an index, so each plan carries a stale
// check: the runner checks LINDEX atomically with the write (Lua) and answers 409
// if it is not oldValue.
const { randomUUID } = require('crypto');
const { itemError } = require('./errors');

function value(body, name = 'value') {
    if (typeof body[name] !== 'string') {
        throw itemError(`"${name}" is required`);
    }
    return body[name];
}

function target(key, body) {
    const { index } = body;
    if (!Number.isInteger(index) || index < 0) {
        throw itemError('"index" must be a non-negative integer');
    }
    return {
        index,
        expect: {
            argv: ['LINDEX', key, index],
            equals: value(body, 'oldValue'),
            message: 'List changed, reload and try again',
            code: 'STALE'
        }
    };
}

module.exports = {
    // body: { index, oldValue, value }
    set(key, body) {
        const { index, expect } = target(key, body);
        return { commands: [['LSET', key, index, value(body)]], expect };
    },
    // body: { value }; tail only.
    add(key, body) {
        return { commands: [['RPUSH', key, value(body)]] };
    },
    // body: { index, oldValue }. LREM only matches by value, so tombstone the
    // index first to remove that element and not an equal one nearer the head.
    remove(key, body) {
        const { index, expect } = target(key, body);
        const tombstone = `__deleted__${randomUUID()}`;
        return {
            commands: [
                ['LSET', key, index, tombstone],
                ['LREM', key, 1, tombstone]
            ],
            expect
        };
    }
};
