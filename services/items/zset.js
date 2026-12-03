// Sorted-set Item handler (see ./hash.js for the handler contract).
const { itemError } = require('./errors');

function text(body, name) {
    const v = body[name];
    if (typeof v !== 'string' || v === '') {
        throw itemError(`"${name}" is required`);
    }
    return v;
}

function score(body) {
    const n = body.score;
    const ok =
        (typeof n === 'number' && Number.isFinite(n)) ||
        (typeof n === 'string' && n.trim() !== '' && Number.isFinite(+n));
    if (!ok) {
        throw itemError('"score" must be a number');
    }
    return String(n);
}

module.exports = {
    // body: { member, score, newMember? }; newMember renames, keeping score.
    set(key, body) {
        const member = text(body, 'member');
        const s = score(body);
        const next =
            body.newMember === undefined ? member : text(body, 'newMember');
        return {
            commands:
                next === member
                    ? [['ZADD', key, s, member]]
                    : [
                          ['ZREM', key, member],
                          ['ZADD', key, s, next]
                      ],
            // A rename must not overwrite another member.
            expect:
                next === member
                    ? undefined
                    : {
                          argv: ['ZSCORE', key, next],
                          equals: null,
                          message: `Member "${next}" already exists`,
                          code: 'EXISTS'
                      }
        };
    },
    add(key, body) {
        return { commands: [['ZADD', key, score(body), text(body, 'member')]] };
    },
    remove(key, body) {
        return { commands: [['ZREM', key, text(body, 'member')]] };
    }
};
