// Every MCP tool the server registers, in registry order, built with Redis
// Deck's own zod.
const { z } = require('zod');
const { buildTool } = require('./shared');

module.exports = [
    ...require('./read'),
    ...require('./write'),
    ...require('./workflows')
].map((def) => buildTool(def, z));
