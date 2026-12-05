// What AI access lets an AI client or the AI assistant see of a tool's result.
// A tool's run returns everything (ADR 0007); Redis Deck narrows it here.
const { getAiAccess } = require('../aiAccess');

const views = {
    // "See keys" off: the Connection does not exist for any AI.
    list_connections: (data) => ({
        ...data,
        connections: data.connections.filter((c) => getAiAccess(c.id).keys)
    }),
    // "See values" off: no value, no truncation to report.
    get_key: (data, { connectionId }) => {
        if (getAiAccess(connectionId).values) return data;
        const { value, truncated, ...rest } = data;
        return rest;
    }
};

const aiView = (tool, args, data) => views[tool.name]?.(data, args) ?? data;

module.exports = { aiView };
