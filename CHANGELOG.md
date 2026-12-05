# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.6.0]

### Added

- Embedding API: a `redis-deck/embed` library entry that lends Redis Deck's Key and INFO tools, and with a plugins folder its Workflow tools, to a host app's own MCP server. `createEmbed({ z, getConnection, redisCliPath?, pluginsDir? })` returns `{ tools, connectionOf }`. See [Embedding API](README.md#embedding-api) for the tool table.
- Each tool has a Level (`browse` < `read` < `write` < `destructive`). Deleting a Key, renaming a Key and running a Workflow are `destructive`.
- Redis Deck's MCP server sets `readOnlyHint` and `destructiveHint` on its tools from their Level.
- Each GitHub Release carries a package tarball, `redis-deck-<version>.tgz`, with a `redis-cli` for macOS (arm64, x64) and Linux (x64).
- zod (`^4`) is a peer dependency.

### Changed

- AI access, hidden fields, tool switches, approvals and AI activity are applied around the tools instead of inside them (ADR 0007). Tool names, inputs and results for AI clients and the AI assistant are unchanged.
- The tools get Connections through one lookup. A changed Connection config opens a new Redis client on the next call.

### Security

- A write or destructive tool call on a Read-only Connection is refused for every caller, the Embedding API included.
- Tool errors are scrubbed of the Connection's host, port, username and password.

## [Unreleased]

### Added

- Initial release
- Web UI for Redis cluster management
- Key search and filtering
- Key CRUD operations (Create, Read, Update, Delete)
- Support for multiple Redis data types (String, Hash, List, Set, Sorted Set)
- Batch delete operations
- Connection management
- Custom Redis command execution
- TTL management
- Key renaming and copying
- Environment switching (staging/production)
- Docker support

### Changed

- N/A

### Fixed

- N/A

### Security

- N/A
