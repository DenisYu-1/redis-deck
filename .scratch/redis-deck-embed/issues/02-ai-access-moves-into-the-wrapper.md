# 02: AI access leaves the tools and moves into Redis Deck's wrapper

**What to build:** A tool's `run` does no AI access lookup, no hidden-field masking, no tool switch and no approval: it only does the Redis work. Redis Deck's own MCP server and AI assistant apply all of that around `run`, so users of AI clients and the AI assistant see exactly what they see today. This keeps the tools usable by a host with its own rules (ADR 0007).

**Blocked by:** 01 (the wrapper decides by Level)

**Status:** ready-for-agent

- [ ] `list_connections` run returns every Connection; the wrapper drops those with AI access "See keys" off
- [ ] `get_key` run returns the value (cut to size); the wrapper applies hidden fields and drops the value when "See values" is off
- [ ] A call on a Connection with "See keys" off is still refused, as today
- [ ] Turned-off tools are still hidden from the list and refused when called
- [ ] A write on a Connection with "ask before writes" still asks; a denied one is still refused and logged
- [ ] Existing AI access, hidden fields, approval, tool switch and AI activity suites pass unchanged
