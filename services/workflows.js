const fs = require('fs');
const path = require('path');
const { getDataDir } = require('./dataDir');
const { execRedisCommand, execArgv } = require('./redis');

const CONFIG_DIR = path.join(__dirname, '..', 'client', 'plugins', 'config');
const externalDir = () => path.join(getDataDir(), 'plugins');
// SQLite only for the run history: the embed path never opens it.
const getDatabase = () => require('./database').getDatabase();
const ID_RE = /^[A-Za-z0-9_-]+$/;
const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HISTORY_LIMIT = 50;

class WorkflowError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const isValidPlugin = (p) =>
    typeof p === 'object' &&
    p !== null &&
    typeof p.id === 'string' &&
    ID_RE.test(p.id) &&
    (p.actions === undefined || Array.isArray(p.actions));

// A manifest's valid plugin entries; a missing or malformed manifest is empty.
function readManifest(file) {
    try {
        const { plugins } = JSON.parse(fs.readFileSync(file, 'utf8')) ?? {};
        return Array.isArray(plugins) ? plugins.filter(isValidPlugin) : [];
    } catch {
        return [];
    }
}

// A Workflow registry over manifests (merged by plugin id, last wins) and
// handler folders (first match wins); both are functions so DATA_DIR is read
// at call time.
function createRegistry({ manifests, handlerDirs }) {
    function loadPlugins() {
        const merged = new Map();
        for (const file of manifests()) {
            for (const p of readManifest(file)) {
                merged.set(p.id, { ...merged.get(p.id), ...p });
            }
        }
        return [...merged.values()].filter((p) => p.enabled !== false);
    }

    function loadHandler(pluginId, actionId) {
        if (!ID_RE.test(pluginId) || !ID_RE.test(actionId)) {
            return null;
        }
        for (const dir of handlerDirs()) {
            const file = path.join(dir, pluginId, `${actionId}.js`);
            if (fs.existsSync(file)) {
                return require(file);
            }
        }
        return null;
    }

    // Plugins that define actions with a handler on disk.
    function listWorkflows() {
        return loadPlugins()
            .map((p) => ({
                id: p.id,
                name: p.name,
                actions: (p.actions ?? [])
                    .filter((a) => loadHandler(p.id, a.id))
                    .map((a) => ({
                        ...a,
                        writes: Boolean(a.writes),
                        inputs: a.inputs ?? [],
                        fullId: `${p.id}.${a.id}`
                    }))
            }))
            .filter((p) => p.actions.length > 0);
    }

    function findWorkflow(fullId) {
        const [pluginId, actionId, ...rest] = String(fullId).split('.');
        if (!pluginId || !actionId || rest.length) {
            return null;
        }
        const action = listWorkflows()
            .find((p) => p.id === pluginId)
            ?.actions.find((a) => a.id === actionId);
        return action
            ? { action, handler: loadHandler(pluginId, actionId) }
            : null;
    }

    return { listWorkflows, findWorkflow };
}

// Redis Deck's own: built-in, config override, External (DATA_DIR/plugins).
const appRegistry = createRegistry({
    manifests: () => [
        path.join(CONFIG_DIR, 'config.json'),
        path.join(CONFIG_DIR, 'config.override.json'),
        path.join(externalDir(), 'config.json')
    ],
    handlerDirs: () => [
        externalDir(),
        path.join(__dirname, 'workflows'),
        path.join(__dirname, 'workflows', 'extensions')
    ]
});

// Only the Plugins in one folder, in the External Plugin layout.
const folderRegistry = (dir) =>
    createRegistry({
        manifests: () => [path.join(dir, 'config.json')],
        handlerDirs: () => [dir]
    });

// Validate raw form values against the manifest; returns typed values with
// defaults applied or throws WorkflowError(400).
function validateInputs(action, raw = {}) {
    const out = {};
    for (const input of action.inputs) {
        const label = input.label || input.name;
        let v = raw[input.name];
        if (v === undefined || v === null || v === '') {
            v = input.def;
        }
        if (v === undefined || v === null || v === '') {
            if (input.required) {
                throw new WorkflowError(400, `${label} is required`);
            }
            continue;
        }
        v = String(v).trim();
        if (input.type === 'int') {
            if (!/^-?\d+$/.test(v)) {
                throw new WorkflowError(400, `${label} must be an integer`);
            }
            v = Number(v);
        } else if (input.type === 'uuid') {
            if (!UUID_RE.test(v)) {
                throw new WorkflowError(400, `${label} must be a valid UUID`);
            }
        } else if (input.type === 'select') {
            const options = (input.options ?? []).map((o) =>
                String(o.value ?? o)
            );
            if (!options.includes(v)) {
                throw new WorkflowError(
                    400,
                    `${label} must be one of: ${options.join(', ')}`
                );
            }
        }
        out[input.name] = v;
    }
    return out;
}

function makeContext(env, tier) {
    return {
        env,
        tier,
        exec: (command) => execRedisCommand(command, env),
        // argv form: parsed JSON reply, no quoting needed (use for JSON values)
        argv: (...args) => execArgv(args, env)
    };
}

async function plan(workflow, env, rawInputs, connection) {
    const inputs = validateInputs(workflow.action, rawInputs);
    const result = await workflow.handler.plan(
        inputs,
        makeContext(env, connection.tier)
    );
    return { inputs, ...result };
}

// Writes a run to the run history, as the Workflows page shows it.
function recordRun({ fullId, env, tier, inputs, ok, text }) {
    getDatabase()
        .prepare(
            `INSERT INTO workflow_runs (action_id, connection_id, tier, inputs, ok, text, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
            fullId,
            env,
            tier,
            JSON.stringify(inputs),
            ok ? 1 : 0,
            String(text ?? ''),
            Date.now()
        );
}

// record(run) is called with every run, failed or not; the embed path passes
// one that records nothing.
async function run(workflow, env, rawInputs, connection, record = recordRun) {
    const inputs = validateInputs(workflow.action, rawInputs);
    const tier = connection.tier || 'local';
    let ok = true;
    let text;
    try {
        ({ text } = await workflow.handler.run(inputs, makeContext(env, tier)));
    } catch (error) {
        ok = false;
        text = error?.message ?? String(error);
    }
    record({ fullId: workflow.action.fullId, env, tier, inputs, ok, text });
    return { ok, text, inputs };
}

function getHistory(fullId) {
    return getDatabase()
        .prepare(
            'SELECT id, connection_id, tier, inputs, ok, text, created_at FROM workflow_runs WHERE action_id = ? ORDER BY id DESC LIMIT ?'
        )
        .all(fullId, HISTORY_LIMIT)
        .map((r) => ({
            id: r.id,
            connection: r.connection_id,
            tier: r.tier,
            inputs: JSON.parse(r.inputs),
            ok: r.ok === 1,
            text: r.text,
            at: r.created_at
        }));
}

module.exports = {
    WorkflowError,
    listWorkflows: appRegistry.listWorkflows,
    findWorkflow: appRegistry.findWorkflow,
    folderRegistry,
    validateInputs,
    plan,
    run,
    getHistory
};
