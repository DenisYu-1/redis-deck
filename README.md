<img src="client/assets/logo.svg" alt="RedisDeck" width="500">

[![Release](https://img.shields.io/github/v/release/DenisYu-1/redis-deck)](https://github.com/DenisYu-1/redis-deck/releases)
[![CI](https://github.com/DenisYu-1/redis-deck/actions/workflows/ci.yml/badge.svg)](https://github.com/DenisYu-1/redis-deck/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/DenisYu-1/redis-deck)](LICENSE)

**A desktop and web UI for Redis and Redis Cluster. Guarded writes for production, extendable with your own Workflows.**

![Keys page: Key tree with a JSON value decoded in the inspector](docs/screenshots/keys.png)

## Why RedisDeck

- **Your own Workflows.** Turn the commands your team runs by hand into form-driven actions with typed inputs, a dry-run plan and per-Connection run history. One JSON entry and one small JS handler per action.
- **Safe on production.** Tag each Connection `local`, `staging` or `production`. Make it **Read-only**, or require the user to type the Connection name before any write (**Confirm writes**). The server enforces both, not just the UI.
- **Works on clusters other clients choke on.** RedisDeck talks to Redis through `redis-cli`, so cluster Nodes that advertise addresses your machine can't reach (Docker, NAT) and MOVED redirects just work.

## Features

- **Keys**: search by Key pattern across every cluster Node, with paginated results showing type, TTL and size. Saved searches live in the sidebar.
- **Values**: view and edit strings, hashes, lists, sets and sorted sets. Values are decoded as JSON or PHP-serialized, with a raw view as fallback.
- **Bulk actions**: set TTL, export or delete many Keys at once. Rename Keys, or copy them to another Connection.
- **Statistics Boards**: key metrics, memory, keyspace, hit rate and ops/sec trends (1H to 30D), command stats, slow log and memory by Key pattern. Snapshots are kept for 30 days.
- **Connections**: TLS, ACL users and cluster mode. Test a Connection before saving it, reorder Connections by drag and drop, and import or export them as JSON.
- **Light and dark theme.**

| Workflow on a Read-only production Connection                                                              | Statistics Overview Board                                                                                       |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| ![Workflow dry-run with Run blocked on a read-only production Connection](docs/screenshots/production.png) | ![Statistics Overview Board with 24h memory, keyspace, hit rate and ops/sec charts](docs/screenshots/stats.png) |

## Install

### Desktop app (macOS, Linux)

Download from [Releases](https://github.com/DenisYu-1/redis-deck/releases). On macOS, pick `arm64` for Apple Silicon or `x64` for Intel; on Linux, use the `.AppImage` (x64). `redis-cli` is bundled, so you don't need to install Redis.

<details>
<summary>macOS: "damaged" / "cannot verify" on first launch</summary>

The app is not notarized. Dismiss the dialog, then open **System Settings → Privacy & Security** and click **Open Anyway** next to Redis Deck. Or run:

```bash
xattr -cr "/Applications/Redis Deck.app"
```

</details>

<details>
<summary>Linux notes</summary>

```bash
chmod +x Redis-Deck-*.AppImage
./Redis-Deck-*.AppImage
```

- Requires glibc 2.35+ (built on Ubuntu 22.04).
- Requires FUSE 2 (`sudo apt install libfuse2`). Without it, run with `--appimage-extract-and-run`.
- If startup fails because unprivileged user namespaces are restricted (Ubuntu 24.04+), allow them with `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`. `--no-sandbox` also works, but it disables Chromium's sandbox, so use it only as a last resort.
- Data lives in `~/.config/`. The Linux build is best effort and has no testing beyond the packaged smoke check.

</details>

Connections, Saved searches and statistics are stored in the per-user app data folder (`~/Library/Application Support/` on macOS).

### Docker

```bash
git clone https://github.com/DenisYu-1/redis-deck.git && cd redis-deck
docker compose up -d
```

Open http://localhost:2222 and add a Connection.

Connections (including passwords), Saved searches and statistics are stored in `./data` next to `docker-compose.yml`. Keep that folder private and back it up.

### From source

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Writing a Workflow

This builds the Workflow into your own build from source. To add one to the Docker image or the Desktop app without rebuilding, use an [External Plugin](#external-plugins) instead.

Declare the action in `client/plugins/config/config.override.json`:

```json
{
    "plugins": [
        {
            "id": "ops",
            "name": "Ops",
            "actions": [
                {
                    "id": "flush-user-cache",
                    "title": "Flush user cache",
                    "writes": true,
                    "inputs": [
                        {
                            "name": "userId",
                            "label": "User id",
                            "type": "int",
                            "required": true
                        }
                    ]
                }
            ]
        }
    ]
}
```

Then add the handler at `services/workflows/extensions/ops/flush-user-cache.js`:

```js
module.exports = {
    async plan({ userId }) {
        return { text: `Would delete user:${userId}:cache` }; // dry run, must not write
    },
    async run({ userId }, ctx) {
        await ctx.exec(`DEL user:${userId}:cache`);
        return { text: 'Deleted' };
    }
};
```

The action appears in the sidebar. Because it has `"writes": true`, it is refused on Read-only Connections and asks for confirmation on Confirm-writes Connections. Input types, the handler API and the routes are documented in [client/plugins/README.md](client/plugins/README.md).

## External Plugins

Public builds (Docker image, Desktop app) ship only the built-in Plugins. To add your own Workflows without rebuilding, install them as an **External Plugin** in the `plugins/` folder inside the app's data folder:

```
<data folder>/plugins/
├── config.json                  # manifest, same schema as above
└── ops/                         # one folder per Plugin id
    └── flush-user-cache.js      # one handler per action id (plan + run)
```

Where the data folder is:

| Target             | Data folder                                     |
| ------------------ | ----------------------------------------------- |
| Desktop app, macOS | `~/Library/Application Support/redis-deck/data` |
| Desktop app, Linux | `~/.config/redis-deck/data`                     |
| Docker             | `./data` next to `docker-compose.yml`           |
| From source        | `data/` in the repo (or `$DATA_DIR`)            |

In Docker, `docker-compose.yml` bind-mounts `./data:/app/data`, so create `./data/plugins/` on the host.

- **Restart** the app (or `docker compose restart`) after adding or changing files; handlers are not hot-reloaded.
- An External Plugin entry with the same `id` as a built-in one is merged over it field by field: its fields win, so giving `actions` replaces the built-in Workflow list. `"enabled": false` hides the Plugin.
- A missing or malformed `config.json` is ignored. A Workflow without a handler file is not listed. Plugin ids and action ids may contain only letters, digits, `_` and `-`.
- Write Workflows still honour Read-only and Confirm-writes Connections.

> **Warning:** handlers are arbitrary JavaScript run by the backend with the app's permissions. Anyone who can write to the data folder can run code as the app, so never share the data folder (in Docker, the `./data` folder on the host) with untrusted users.

## Embedding API

An app that runs its own MCP server can lend Redis Deck's Redis tools from the `redis-deck/embed` entry. The host owns its Connections and its permissions: Redis Deck gives each tool a **Level**, and the host decides who may call it, when to ask its user, and what to redact and log. The package's main entry stays the Electron app. The embed entry never loads it or SQLite, and reads no environment variable.

### Install

Each GitHub Release carries a package tarball, `redis-deck-<version>.tgz`, with a `redis-cli` for macOS (arm64, x64) and Linux (x64). Pin the tag:

```bash
yarn add https://github.com/DenisYu-1/redis-deck/releases/download/v1.6.0/redis-deck-1.6.0.tgz zod@^4
```

zod is a peer dependency (`^4`), so the host's own zod is the only copy.

### Contract

```js
const { z } = require('zod');
const { createEmbed } = require('redis-deck/embed');

const { tools, connectionOf } = createEmbed({
    z, // the host's zod; every input schema is built with it
    getConnection, // (id) => Connection | undefined, called on every tool call
    redisCliPath, // optional: your own redis-cli build
    pluginsDir // optional: a folder in the External Plugin layout
});

// tool: { name, description, level, inputSchema, run(args) }
for (const tool of tools) {
    registerWithYourServer(tool, async (args) => {
        const connectionId = connectionOf(args);
        // Compare tool.level with what you allow on that Connection and ask
        // your user if you want to; then run, redact and log the result.
        return tool.run(args);
    });
}
```

`getConnection(id)` returns a Connection with the same fields Redis Deck stores, so Connections synced from Redis Deck map one to one:

```
{ host, port, username?, password?, tls, verifyTls?, cluster, db?, tier, readOnly }
```

- It is called on every tool call, so an edit applies to the next call. A changed host, port, password or TLS setting opens a new Redis client.
- An unknown id makes `run` throw an error that names only the id.
- **Tier** is `local`, `staging` or `production`. A missing or unknown Tier is `local`. Use it to set default Levels per Tier.
- `connectionOf(args)` returns the call's Connection id (`args.connectionId`), so you don't need to know each tool's arguments. Every tool that touches Redis takes a `connectionId`.
- `redis-cli` is taken from `redisCliPath`, else the bundled build for the current platform and architecture, else `redis-cli` on PATH. Windows has no bundled build.
- Create one instance per process: it sets a process-wide Connection lookup and `redis-cli` path.

### Levels

Each tool has one Level on a strictly ordered ladder: `browse` < `read` < `write` < `destructive`. "Allowed up to `read`" is one comparison. `off` is a host setting for a Connection, never a tool's Level. Deleting a Key, a rename that can overwrite its target Key, and running a Workflow (arbitrary code) are `destructive`.

`run` does the Redis work, and for every caller only three things more:

- It refuses a `write` or `destructive` call on a **Read-only** Connection, whatever the host allows.
- It throws errors scrubbed of the Connection's host, port, username and password.
- It cuts strings to 4096 characters and collections to 100 items, and sets `truncated: true`. There is no total size cap.

It does no permission check, approval, tool switch or activity logging. Results are plain JSON objects.

### Tools

Tool names are stable between releases. `?` marks an optional input.

| Name                   | Level         | Input                                                                                                                   |
| ---------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `redis_scan_keys`      | `browse`      | `connectionId`, `pattern?` (default `*`), `count?` (default 100, max 500)                                               |
| `redis_get_key`        | `read`        | `connectionId`, `key`                                                                                                   |
| `redis_get_info`       | `read`        | `connectionId`, `section?`                                                                                              |
| `redis_set_key`        | `write`       | `connectionId`, `key`, `value`, `type?` (`string`, `hash`, `list`, `set`, `zset`; default `string`), `ttl?` (default 0) |
| `redis_set_ttl`        | `write`       | `connectionId`, `key`, `seconds`                                                                                        |
| `redis_remove_ttl`     | `write`       | `connectionId`, `key`                                                                                                   |
| `redis_zadd`           | `write`       | `connectionId`, `key`, `members` (`[{ member, score }]`)                                                                |
| `redis_set_hash_field` | `write`       | `connectionId`, `key`, `field`, `value`                                                                                 |
| `redis_delete_key`     | `destructive` | `connectionId`, `key`                                                                                                   |
| `redis_rename_key`     | `destructive` | `connectionId`, `key`, `newKey`                                                                                         |
| `redis_list_workflows` | `browse`      | none                                                                                                                    |
| `redis_plan_workflow`  | `read`        | `connectionId`, `fullId`, `inputs?`                                                                                     |
| `redis_run_workflow`   | `destructive` | `connectionId`, `fullId`, `inputs?`                                                                                     |

The three Workflow tools exist only when you pass `pluginsDir`. Without it, no plugin code runs in your process. Workflows load only from that folder, in the [External Plugin](#external-plugins) layout, so you can point it at Redis Deck's own `plugins/` folder to share its Workflows. Runs from a host are not recorded in Redis Deck's run history.

### The host's duties

- **Rebuild native modules for your Electron.** `better-sqlite3` is still a dependency of the package because Redis Deck's app needs it, even though the embed entry never loads it.
- **Unpack `redis-cli/**` from asar.** A binary inside an asar archive can't be run, so add `node_modules/redis-deck/redis-cli/**` to your asar unpack list.
- **Sign `redis-cli` with your app**, so macOS notarization accepts it.

> **Warning:**
>
> - Values come back raw, apart from the size cut. AI access ("See keys", "See values") and hidden fields are Redis Deck's own rules and do not apply to a host. Redact on your side.
> - Redaction by JSON key does not see inside a string value. A Key whose value is a JSON string holding a `password` field comes back as one string.
> - A plugins folder is trusted code that runs in your process with your app's permissions. `redis_plan_workflow` is `read` on the assumption that a plan does not write; nothing enforces that.

## How it's built

- **Frontend**: React 18, TypeScript (strict), Vite, Zustand, Chart.js.
- **Backend**: Node.js and Express. Every write route passes through one guard that enforces Read-only and Confirm writes.
- **Transport**: `redis-cli`, by design. Client libraries failed on cluster Node addressing and MOVED redirects, so on clusters every call goes through `redis-cli`. Spawn cost is cut by pipelining many commands through one `redis-cli` stdin session ([ADR 0002](docs/adr/0002-redis-cli-only-transport-on-clusters.md)). Non-clustered Connections use a persistent socket for SCAN. `redis-cli` is spawned with an argv array and no shell, so Key patterns and credentials cannot inject commands.
- **Storage**: SQLite (`better-sqlite3`) with versioned migrations, used for Connections, Saved searches, Workflow history and statistics snapshots.
- **Desktop**: Electron, with a bundled `redis-cli`.
- **Tests**: Jest against a real Redis (no mocks) in CI.

Design decisions are recorded in [docs/adr/](docs/adr/). Domain terms are defined in [GLOSSARY.md](GLOSSARY.md).

## License

[Apache 2.0](LICENSE)
