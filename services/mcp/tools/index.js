// Every MCP tool the server registers, in registry order, built with Redis
// Deck's own zod.
const { z } = require('zod');
const { buildTool } = require('./shared');
const { workflowTools } = require('./workflows');
const workflows = require('../../workflows');

module.exports = [
    ...require('./read'),
    ...require('./write'),
    ...workflowTools({ registry: workflows })
].map((def) => buildTool(def, z));
