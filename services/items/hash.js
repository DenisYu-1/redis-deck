// Hash Item handler. A handler maps an op ('set' | 'add' | 'remove') to a plan
// { commands: argv[], expect?: { argv, equals } } from the request body; the
// dispatcher in ./index.js runs it. Throw itemError for a bad body.
const { itemError } = require('./errors');

function text(body, name) {
    const v = body[name];
    if (typeof v !== 'string' || v === '') {
        throw itemError(`"${name}" is required`);
    }
    return v;
}

function value(body) {
    if (typeof body.value !== 'string') {
        throw itemError('"value" is required');
    }
    return body.value;
}

module.exports = {
    // body: { field, value, newField? }; newField renames the field.
    set(key, body) {
        const field = text(body, 'field');
        const val = value(body);
        const next =
            body.newField === undefined ? field : text(body, 'newField');
        return {
            commands:
                next === field
                    ? [['HSET', key, field, val]]
                    : [
                          ['HDEL', key, field],
                          ['HSET', key, next, val]
                      ],
            // A rename must not overwrite another field.
            expect:
                next === field
                    ? undefined
                    : {
                          argv: ['HEXISTS', key, next],
                          equals: 0,
                          message: `Field "${next}" already exists`,
                          code: 'EXISTS'
                      }
        };
    },
    add(key, body) {
        return { commands: [['HSET', key, text(body, 'field'), value(body)]] };
    },
    remove(key, body) {
        return { commands: [['HDEL', key, text(body, 'field')]] };
    }
};
