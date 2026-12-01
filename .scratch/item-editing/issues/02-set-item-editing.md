# 02: Set Item editing

**What to build:** A user viewing a set Key can add, edit and delete a member, using the route and row UI from ticket 01. See spec: `.scratch/item-editing/spec.md`.

**Blocked by:** 01: Hash Item editing

**Status:** ready-for-agent

- [ ] `SADD` / `SREM` for add and remove; edit is `SREM`+`SADD` in one MULTI
- [ ] Row Edit/Delete and "Add member" in the Key actions row, with the same guard, confirm and last-Item behavior as hash
- [ ] TTL unchanged after every op
- [ ] HTTP tests: add, edit, remove, TTL, last-Item delete
