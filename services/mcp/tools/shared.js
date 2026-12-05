// Pieces every tool group shares: the connectionId argument, the target a
// write names (shown in the approval dialog and logged as AI activity), and
// building a definition with a caller's zod.
const { checkWrite } = require('../../../guards/writeGuard');

// Input schemas are functions of zod, so an embedding host builds them with
// its own copy (one zod per process).
const connectionId = (z) =>
    z.string().describe('Connection id from list_connections');

// target: { label, of(args) -> the Key or Workflow the call acts on }.
const keyTarget = { label: 'Key', of: (args) => args.key };
const workflowTarget = { label: 'Workflow', of: (args) => args.fullId };

// What a tool needs (ADR 0007): browse < read < write < destructive.
const LEVELS = ['browse', 'read', 'write', 'destructive'];
const atLeast = (tool, level) =>
    LEVELS.indexOf(tool.level) >= LEVELS.indexOf(level);
const writes = (tool) => atLeast(tool, 'write');

const READ_ONLY = 403;

// A definition with its schema built from z. Read-only refusal stays inside
// run for every caller (ADR 0001, 0005, 0007).
function buildTool(def, z) {
    const tool = { ...def, inputSchema: def.inputSchema(z) };
    if (writes(def)) {
        tool.run = (args, ctx) => {
            const refusal = checkWrite(args.connectionId);
            if (refusal?.status === READ_ONLY) {
                throw new Error(refusal.error);
            }
            return def.run(args, ctx);
        };
    }
    return tool;
}

module.exports = {
    connectionId,
    keyTarget,
    workflowTarget,
    atLeast,
    writes,
    buildTool
};
