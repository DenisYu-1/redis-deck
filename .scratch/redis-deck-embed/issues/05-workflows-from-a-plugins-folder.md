# 05: Workflows on the embed path from a plugins folder

**What to build:** A host that passes `pluginsDir` to `createEmbed` also gets redis_list_workflows (browse), redis_plan_workflow (read) and redis_run_workflow (destructive). These load External Plugins only from that folder (same layout as Redis Deck's plugins folder, so the app and the host can share it). Without `pluginsDir` there are no Workflow tools. Runs from the host are not written to Redis Deck's Workflow run history; the host's call log is the record.

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] With `pluginsDir`, the three Workflow tools are exported and list, plan and run the Plugins found there
- [ ] Without `pluginsDir`, no Workflow tool is exported
- [ ] The demo Workflows and the private extensions do not appear on the embed path
- [ ] Recording a run is a parameter of the runner: Redis Deck records to SQLite as today, the embed path records nothing
- [ ] The Workflow registry does not load SQLite on the embed path (the "no better-sqlite3" test still passes)
- [ ] A failed run throws a scrubbed error
- [ ] Tested with a temporary plugins folder holding one Plugin; the tool snapshot is updated
- [ ] Redis Deck's Workflows page and Workflow tools behave as before (existing suites pass)
