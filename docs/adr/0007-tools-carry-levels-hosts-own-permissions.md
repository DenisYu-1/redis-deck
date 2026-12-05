# Tools carry a Level; the host that calls them owns permissions

The MCP tools in `services/mcp/tools` serve two callers: Redis Deck's own MCP server and AI assistant, and any Embedding host that imports them through `redis-deck/embed`. A tool definition only says what it needs, as a **Level** (`browse` < `read` < `write` < `destructive`), and how to run. Its `run` does no AI access lookup, no approval, no tool switch and no AI activity logging. Redis Deck applies those in a wrapper around `run`. An Embedding host applies its own rules.

One check stays inside `run`: a `write` or `destructive` tool refuses on a **Read-only connection**. That is a rule about the Connection, not about AI (ADR 0001, 0005), so it holds for every caller.

The Embedding host also owns the Connections: it hands each one to the tools by id, on every call. The embed path therefore uses no SQLite and no data folder. Workflows come only from a plugins folder the host names, which can be the same folder Redis Deck uses, so both run the same Workflows. Runs from the host are not added to Redis Deck's run history, because the host keeps its own call log.

AI access is therefore Redis Deck's rule set, not the Connection's. A Connection with "See values" off in Redis Deck can still be read through an Embedding host that allows it. This is on purpose: the Embedding host has its own rules and asks its own user.

## Considered Options

- **Keep the guards in `run` and let the host add more on top.** Rejected: the host would get two approval dialogs, and two sets of rules that disagree, with no way to tell its user which one refused.
- **Export AI access to the host as data.** Rejected: it ties the host to Redis Deck's rule shapes (ask, see keys, see values) instead of one ordered Level it can compare.

## Consequences

- Classifying a tool is now a security decision. A wrong Level means a host's rules let through more than they meant to. The exported tool list is snapshot-tested, so a changed Level shows up in review. `rename_key` (RENAME overwrites) and `run_workflow` (arbitrary code) are `destructive` for that reason.
- A plugins folder is trusted code that runs inside the Embedding host's process. `plan_workflow` is `read` because a plan is not supposed to write. Nothing enforces that.
- Values reach an Embedding host raw, apart from the size cut. Hidden fields do not apply there, and a host that redacts by JSON key does not see inside a string value.
