# 03: Connections and redis-cli are looked up, not read from SQLite or env

**What to build:** Every place on the tool path that needs a Connection's config (the redis-cli runner, the persistent client, scan pages, the Read-only check, error scrubbing) gets it through one replaceable Connection lookup. Redis Deck's app plugs its SQLite store into it, so nothing changes for users. The redis-cli path is held in the same module state instead of being read from the environment on each call; Redis Deck's own start-up still fills it from `REDIS_CLI_PATH`. Because a host may change a Connection's credentials at any time, the persistent client and the cluster topology cache are keyed by Connection id plus a fingerprint of its config.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] One lookup supplies Connection config to the whole tool path; SQLite is only its Redis Deck implementation
- [ ] The redis-cli path is set once and read from module state; no env read on the tool path
- [ ] Changing a Connection's password (or host, port, TLS) makes the next call open a new client; the old client is closed
- [ ] Existing test suites pass unchanged
- [ ] One new test: change a Connection's config between two calls and see the second call use the new config
