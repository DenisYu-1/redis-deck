# 01: Tools declare a Level instead of `access`

**What to build:** Every MCP tool says what it needs as a **Level** (`browse` < `read` < `write` < `destructive`) instead of `access: 'read' | 'write'`. Redis Deck's MCP server, the tool switches and the write gate decide by Level. Redis Deck users see no change, apart from AI clients now also getting a `destructiveHint`.

Classification (agreed, see ADR 0007):

| Level | Tools |
|---|---|
| browse | list_connections, scan_keys, list_workflows |
| read | get_key, get_info, plan_workflow |
| write | set_key, set_ttl, remove_ttl, zadd, set_hash_field |
| destructive | delete_key, rename_key (RENAME overwrites), run_workflow (arbitrary code) |

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] No tool definition carries `access` any more; each carries one `level` from the ladder above
- [ ] `readOnlyHint` is true for browse and read; `destructiveHint` is true for destructive
- [ ] The tool switches list still marks write and destructive tools as writes
- [ ] The write gate treats write and destructive alike (same approvals, same refusals as today)
- [ ] The assistant code has no reference left to `access`
- [ ] Existing MCP and AI test suites pass unchanged; one new assertion checks the hints match each tool's Level
