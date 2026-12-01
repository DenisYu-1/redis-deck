// Set Item handler (see ./hash.js for the handler contract).
const { itemError } = require('./errors');

function text(body, name) {
    const v = body[name];
    if (typeof v !== 'string' || v === '') {
        throw itemError(`"${name}" is required`);
    }
    return v;
}

module.exports = {
    // body: { member, value }; replaces member with value.
    set(key, body) {
        const member = text(body, 'member');
        const next = text(body, 'value');
        return {
            commands:
                next === member
                    ? [['SADD', key, next]]
                    : [
                          ['SREM', key, member],
                          ['SADD', key, next]
                      ]
        };
    },
    add(key, body) {
        return { commands: [['SADD', key, text(body, 'value')]] };
    },
    remove(key, body) {
        return { commands: [['SREM', key, text(body, 'member')]] };
    }
};
