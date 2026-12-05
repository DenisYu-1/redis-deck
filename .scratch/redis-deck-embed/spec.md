# Spec: Redis Deck tools for an Embedding host

**Status:** ready-for-agent
**Tickets:** `issues/01`–`07` in this folder
**Decisions:** ADR 0007 (tools carry a Level; the host owns permissions), ADR 0001 and 0005 (Read-only is enforced for every caller)

## Problem Statement

An Embedding host runs one MCP server for its whole app and lends tools from libraries. It wants Redis Deck's Redis tools: scanning and reading Keys, writing them, and running Workflows. It decides by its own rules who may call them, when to ask its user, and what to redact and log.

Today Redis Deck's tools cannot be lent to a host:

- **The rules are inside the tools.** A tool's `run` applies Redis Deck's AI access ("See keys", "See values"), hidden fields, tool switches and approvals. A host would get Redis Deck's rules on top of its own: two approval dialogs, and refusals its user cannot explain.
- **Write access is too coarse.** A tool is only `read` or `write`. A host cannot tell deleting a Key from setting a TTL, so it cannot ask before one and not the other.
- **The tools depend on Redis Deck's app.** Connections come from Redis Deck's SQLite store, redis-cli is found through the environment, and Workflows come from Redis Deck's data folder. The host owns its Connections (it can sync them from Redis Deck), and should not have to run Redis Deck's database at all.
- **There is no library entry.** The package's `main` is the Electron app.

## Solution

Redis Deck publishes an **Embedding API**, a separate library entry. A host calls it with:
- its own zod;
- a way to look up a Connection by id;
- optionally, a redis-cli path and a plugins folder.

It gets back a list of tools. Each tool states:
- a stable name;
- a short description;
- the **Level** it needs (`browse` < `read` < `write` < `destructive`);
- its input schema;
- a `run(args)` that does the Redis work and nothing else.

The host compares the tool's Level with what it allows on the Connection, asks its user where it wants, redacts and logs the result, then calls `run`.

One rule stays inside `run` for every caller: a write or destructive call on a **Read-only connection** is refused. Errors never carry a Connection's host, port, username or password. Values are cut to a size that cannot flood an agent's context.

Redis Deck's own MCP server and AI assistant use the same tool definitions. Its AI access, hidden fields, tool switches, approvals and AI activity move into a wrapper around `run`, so its users see no change.

Each GitHub Release also carries a tarball of the package with a redis-cli for each platform Redis Deck builds installers for. A host pins the tag and gets clustered Connections working with no setup.

## User Stories

1. As a host developer, I want to import Redis Deck's tools from a dedicated library entry, so that I don't load the Electron app.
2. As a host developer, I want one factory call that returns all tools, so that registering them is a loop.
3. As a host developer, I want to pass my own zod to the factory, so that every input schema is built with the same zod my app checks with.
4. As a host developer, I want zod declared as a peer dependency, so that my package manager never installs a second copy for Redis Deck.
5. As a host developer, I want each tool to carry a Level, so that I can compare it with what I allow on a Connection.
6. As a host developer, I want the Level ladder to be strictly ordered, so that "allowed up to Read" is a single comparison.
7. As a host developer, I want deleting and overwriting tools marked `destructive`, so that I can ask my user before data is lost and allow plain writes without asking.
8. As a host developer, I want a RENAME that overwrites the target Key marked `destructive`, so that a rename never silently replaces data under a lower Level.
9. As a host developer, I want running a Workflow marked `destructive`, so that arbitrary Workflow code always gets my strictest rule.
10. As a host developer, I want tool names prefixed with `redis_`, so that they don't collide with other libraries' tools in my one MCP server.
11. As a host developer, I want tool names to stay stable between releases, so that my users' settings and logs keep working after an upgrade.
12. As a host developer, I want descriptions that say what a tool does, not who may call it, so that they read right under my rules.
13. As a host developer, I want every tool that touches Redis to take a `connectionId`, so that I know which Connection a call targets.
14. As a host developer, I want a `connectionOf(args)` helper, so that I find a call's Connection without knowing each tool's arguments.
15. As a host developer, I want to supply Connections through a lookup function, so that I stay the only owner of Connection config.
16. As a host developer, I want the lookup called on every tool call, so that an edit to a Connection applies to the next call.
17. As a host developer, I want a changed password, host, port or TLS setting to open a new Redis client, so that a stale client never runs with old credentials.
18. As a host developer, I want the Connection fields to match what Redis Deck stores, so that syncing Connections from Redis Deck maps one to one.
19. As a host developer, I want each Connection's Tier (`local`, `staging`, `production`; missing or unknown means `local`), so that I can set my default Levels per Tier.
20. As a host developer, I want an unknown Connection id to throw a clear error that names only the id, so that my agent can recover.
21. As a host developer, I want `run` to return plain JSON objects, so that I can redact keys like `password`, `token` or `secret` at any depth.
22. As a host developer, I want `run` to throw an Error whose message is scrubbed of Connection config, so that a failed call never leaks credentials into my logs or my agent's context.
23. As a host developer, I want long string values cut to 4096 characters and collections to 100 items, with `truncated: true`, so that one call cannot flood my agent's context.
24. As a host developer, I want `run` to do no permission check, approval, tool switch or AI activity logging, so that only my rules apply.
25. As a host developer, I want `run` to refuse a write or destructive call on a Read-only connection, so that a Connection marked Read-only stays read-only even if my rules let the call through.
26. As a host developer, I want the library to read no environment variables, so that my app's environment cannot change its behaviour.
27. As a host developer, I want the embed path not to load SQLite, so that I don't need Redis Deck's database.
28. As a host developer, I want a redis-cli for my platform bundled in the tarball, so that clustered Connections work without installing anything.
29. As a host developer, I want to override the redis-cli path, so that I can use my own build.
30. As a host developer on a platform without a bundled redis-cli, I want the library to fall back to `redis-cli` on PATH, so that it still works if one is installed.
31. As a host developer, I want to pass a plugins folder and get Workflow tools, so that my users can run the Workflows they use in Redis Deck.
32. As a host developer, I want no Workflow tools when I pass no plugins folder, so that no plugin code runs in my process unless I choose it.
33. As a host developer, I want to point the plugins folder at Redis Deck's own plugins folder, so that the app and my host share the same Workflows.
34. As a host developer, I want listing Workflows to give each one's id, title, description, `writes` flag and inputs, so that my agent can call one correctly.
35. As a host developer, I want planning a Workflow to be `read`, so that my agent can preview a run without my strictest rule.
36. As a host developer, I want host runs left out of Redis Deck's run history, so that my call log is the one record.
37. As a host developer, I want a tarball attached to each GitHub Release, so that I can pin an exact tag.
38. As a host developer, I want the README to list my duties (rebuild native modules for my Electron, unpack redis-cli from asar, sign it), so that my build works the first time.
39. As a host developer, I want the README to warn that values come back raw and that a plugins folder is trusted code, so that I can design my redaction and my settings for that.
40. As a host developer, I want a table of tool names, Levels and input fields for each release, so that I can review what I register.
41. As a host's user, I want my host's Levels and approvals to decide what an agent may do on my Connections, so that I manage AI access in one place.
42. As a host's user, I want a Read-only connection to refuse writes whatever my host's settings say, so that the strongest safety setting always holds.
43. As a Redis Deck user with AI clients, I want every tool to keep its name, input and result, so that my AI clients keep working.
44. As a Redis Deck user, I want AI access "See keys" off to keep hiding the Connection from AI clients and the AI assistant.
45. As a Redis Deck user, I want AI access "See values" off and my hidden fields to keep masking values from AI clients and the AI assistant.
46. As a Redis Deck user, I want "ask before writes" to keep asking me before an AI writes, so that approvals work as before.
47. As a Redis Deck user, I want writes and deletes still refused where AI access says no, with the same messages.
48. As a Redis Deck user, I want tool switches to keep hiding and refusing the tools I turned off.
49. As a Redis Deck user, I want AI activity to keep recording every call AI clients and the AI assistant make.
50. As a Redis Deck user, I want my AI clients told which tools are destructive, so that a client that shows MCP hints can warn me.
51. As a Redis Deck user, I want Workflow runs from the app and from Redis Deck's AI tools to stay in the run history.
52. As a Redis Deck maintainer, I want one set of tool definitions for both callers, so that a fix lands once.
53. As a Redis Deck maintainer, I want a snapshot of every tool's name, Level and input schema, so that an accidental change shows up in review.
54. As a Redis Deck maintainer, I want the Desktop app to start and behave as before after the library entry is added.

## Implementation Decisions

**Level**
- Each tool definition replaces `access` with `level` on the ladder `browse` < `read` < `write` < `destructive`. `off` is a host setting for a Connection, never a tool's Level.
- Classification:

  | Level | Tools |
  |---|---|
  | browse | list_connections, scan_keys, list_workflows |
  | read | get_key, get_info, plan_workflow |
  | write | set_key, set_ttl, remove_ttl, zadd, set_hash_field |
  | destructive | delete_key, rename_key, run_workflow |

- Redis Deck's MCP server derives `readOnlyHint` (browse, read) and `destructiveHint` (destructive) from the Level. The tool switch list and the write gate treat write and destructive alike, as `write` is treated today.

**Guards out of `run`**
- `run` does the Redis work only. Redis Deck applies everything else in a wrapper: AI access ("See keys" filtering and hiding, "See values", write, Workflows, ask), hidden fields, tool switches, approvals and AI activity. That's ADR 0007.
- Redis Deck's own names, results and messages don't change. Only the embed export adds the `redis_` prefix.

**Inside `run`, for every caller**
- Read-only refusal for write and destructive tools, with today's message (ADR 0001, 0005). Confirm writes stays a check for people in the app only (ADR 0005).
- Error scrubbing of the Connection's host, port, username and password, done by the library and not left to the host.
- The value cut: 4096 characters per string, 100 items per collection, `truncated: true`. No total byte cap.

**Connection lookup**
- The tool path gets Connection config only through one lookup. Redis Deck's app plugs in its SQLite store. The Embedding API plugs in the host's function.
- The host's lookup returns:

  ```
  { host, port, username?, password?, tls, verifyTls?, cluster, db?, tier, readOnly } | undefined
  ```

- The persistent Redis client and the cluster topology cache are keyed by Connection id plus a fingerprint of its config. A changed config opens a new client and closes the old one.
- The redis-cli path is held in module state. Redis Deck's start-up fills it from its environment; the Embedding API fills it from the option, or from the bundled binary for the current platform and architecture, or from PATH.

**Embedding API**
- A separate package subpath, `redis-deck/embed`. `main` stays the Electron app.
- Contract:

  ```
  createEmbed({ z, getConnection, redisCliPath?, pluginsDir? }) -> { tools, connectionOf }
  tool: { name, description, level, inputSchema, run(args) }
  connectionOf(args) -> args.connectionId
  ```

- Input schemas are built from the `z` passed in. Redis Deck's own app passes its own zod.
- zod is a peer dependency (`^4`). One instance per process.
- Exported tools:
  - always: the 10 Key and INFO tools;
  - only with `pluginsDir`: the 3 Workflow tools.
- `list_connections` is not exported, because the host lists its own Connections.

**Workflows**
- With `pluginsDir`, Plugins are loaded only from that folder, in the External Plugin layout. Neither the demo Workflows nor the private extensions appear on the embed path.
- Recording a run becomes a parameter of the runner. Redis Deck records to SQLite as today; the embed path records nothing.
- A plugins folder is trusted code that runs in the host's process. `plan_workflow` is `read` on the assumption that a plan doesn't write, and nothing enforces that.

**Packaging and release**
- A `files` whitelist limits the tarball to the server-side code the embed path needs, plus the bundled redis-cli.
- `better-sqlite3` stays a dependency because Redis Deck's app needs it. The embed path never loads it.
- Each installer job of the release workflow keeps its redis-cli build. A new job after them collects the builds into per-platform folders (darwin-arm64, darwin-x64, linux-x64), runs `yarn pack` and uploads the tarball to the same Release.
- There's no Windows binary yet. The release workflow still bumps the version and tags. This change ships as 1.6.0.

## Testing Decisions

**What makes a good test**
- Tests go through a public seam and check what a caller sees: results, errors, refusals, the tool list.
- They don't check which internal module did the work.
- They run against the real test Redis with no mocks, as all backend tests in this repo do.

**Seam A, new: the Embedding API**
- Tests import the library entry, call the factory with a plain Connection object (not a SQLite row) and call `run` with no gate involved. They cover:
  - every tool's result;
  - Read-only refusal;
  - scrubbed errors;
  - the value cut;
  - an unknown Connection id;
  - a changed password taking effect on the next call;
  - Workflow tools present with a temporary plugins folder and absent without one;
  - importing the entry never loading `better-sqlite3`.
- A committed snapshot of every tool's name, Level and input schema as JSON Schema.

**Seam B, existing: Redis Deck's MCP server through the in-memory MCP client**
- The current suites for read tools, write tools, Workflow tools, AI access, AI access on writes, approvals, tool switches, hidden fields, AI activity and error scrubbing are the wrapper's tests. They must pass **unchanged**, which shows Redis Deck users see no difference.
- Added: one assertion that each tool's MCP hints match its Level, and one test that a changed Connection config is used on the next call.

**Prior art**
- The MCP suites built on the in-memory client helper and the guarded-Connection helper.
- The test Key helpers with the `test:*` prefix.

**Not automated**
- The release job's tarball. It is checked by running `yarn pack` locally and inspecting its contents; the first real Release run is its end-to-end test.

## Out of Scope

- A Windows redis-cli in the tarball.
- More than one Embedding API instance per process.
- A callback for Workflow runs (`onWorkflowRun`) or any shared run history between the app and a host.
- A total byte cap on results beyond the per-string and per-collection cut.
- Exporting AI access, hidden fields or tool switches to a host.
- Moving `better-sqlite3` to optional dependencies. That waits until it actually breaks a host's build.
- Publishing to a package registry. Hosts pin the GitHub Release tarball.
- A command or Console tool for AI. There's still none (ADR 0006).
- Naming any particular host anywhere in this repo.

## Further Notes

- **Main alternative considered:** the host runs Redis Deck's stdio MCP server as a child process instead of importing the code. It was not chosen because the host lends tools in-process. If that ever changes, the subprocess route avoids the native-module, zod and singleton concerns.
- **Values reach a host raw**, apart from the size cut. A host that redacts by JSON key doesn't see inside a string value that holds JSON. This is documented, not solved.
- **Classifying a tool is a security decision.** A wrong Level lets a host's rules through more than they meant. The snapshot test catches a changed Level, not a wrong first one, so review the classification table above with care.
- **The host must** rebuild native modules for its Electron, unpack `redis-cli/**` from asar, and sign it with the app for macOS notarization.
