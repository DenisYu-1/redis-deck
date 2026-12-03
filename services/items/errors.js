const itemError = (message, status = 400, code = 'BAD_VALUE') =>
    Object.assign(new Error(message), { code, status });

module.exports = { itemError };
