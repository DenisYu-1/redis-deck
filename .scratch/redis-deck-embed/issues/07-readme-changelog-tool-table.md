# 07: README, CHANGELOG and the tool table

**What to build:** A host developer can read how to use the embed entry without reading the code, and the release says what changed.

**Blocked by:** 05, 06

**Status:** ready-for-agent

- [ ] README has an embed section: the contract, the Level ladder, Tier (`local`, `staging`, `production`; missing or unknown is `local`), and `connectionOf`
- [ ] README lists the host's duties: rebuild native modules for its Electron, unpack `redis-cli/**` from asar and sign it with the app
- [ ] README warns: values are returned raw (AI access and hidden fields are Redis Deck's own rules), redaction by JSON key does not see inside string values, and a plugins folder is trusted code that runs in the host's process
- [ ] The README never names a particular host
- [ ] CHANGELOG has a 1.6.0 entry
- [ ] The final tool table (name, level, input fields) is reported with the expected tag `v1.6.0`
