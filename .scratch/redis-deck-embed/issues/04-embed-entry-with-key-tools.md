# 04: Embed entry with the Key tools

**What to build:** An Embedding host can import `redis-deck/embed`, call `createEmbed({ z, getConnection, redisCliPath? })` and get `{ tools, connectionOf }`. It can then run any Key or INFO tool against its own Connection, with no Redis Deck data folder, SQLite or env involved. The host owns permissions; the tools only describe themselves and run.

Contract:
- `z`: the host's zod 4; every `inputSchema` is built with it, so only one zod is ever involved. Redis Deck's own app passes its copy.
- `getConnection(id)` returns `{ host, port, username?, password?, tls, verifyTls?, cluster, db?, tier, readOnly }` or `undefined`, and is called on every tool call.
- `tools`: `{ name, description, level, inputSchema, run(args) }`. The names are today's with a `redis_` prefix: redis_scan_keys (browse), redis_get_key and redis_get_info (read), redis_set_key, redis_set_ttl, redis_remove_ttl, redis_zadd and redis_set_hash_field (write), redis_delete_key and redis_rename_key (destructive).
- `connectionOf(args)` returns `args.connectionId`.
- One instance per process.

**Blocked by:** 01, 02, 03

**Status:** ready-for-agent

- [ ] The package exposes the `./embed` subpath (plus `./package.json`); the Electron app still starts (`electron:smoke`)
- [ ] zod is a peer dependency `^4`; the embed path never requires its own zod
- [ ] `run` returns plain JSON-able objects and keeps the 4096-character / 100-item cut with `truncated: true`
- [ ] A write or destructive `run` on a Connection with `readOnly: true` throws, with today's Read-only message
- [ ] Every error thrown by `run` is scrubbed of the Connection's host, port, username and password
- [ ] An unknown Connection id throws a clear error naming only the id
- [ ] Every tool's `run` is tested against the test Redis with a plain Connection object and no gate
- [ ] Importing the entry never loads `better-sqlite3` (tested)
- [ ] A snapshot of each tool's name, level and the JSON Schema of its inputs is committed
