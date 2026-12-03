# 06: Release tarball with bundled redis-cli

**What to build:** Each GitHub Release also carries a tarball of the package that a host can pin by tag. It ships a redis-cli for each platform Redis Deck builds installers for (darwin-arm64, darwin-x64, linux-x64), so clustered Connections work in the host with no setup. The embed entry uses the bundled binary for the current platform by default; `redisCliPath` overrides it, and on a platform with no bundled binary (Windows) it falls back to `redis-cli` on PATH.

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] The package has a `files` whitelist: server-side code the embed path needs, plus `redis-cli/`; no client, dist, electron or design files
- [ ] Each installer job also keeps its built redis-cli (with its OpenSSL libraries) as a workflow artifact
- [ ] A new release job, after all installer jobs, puts them in `redis-cli/<platform>-<arch>/`, runs `yarn pack` and uploads the tarball to the same Release
- [ ] The embed entry resolves the bundled redis-cli by platform and arch; `redisCliPath` wins; a missing binary falls back to PATH
- [ ] No local version bump: the release workflow bumps and tags as today
- [ ] Checked locally: `yarn pack` succeeds and the tarball listing holds only the expected files
