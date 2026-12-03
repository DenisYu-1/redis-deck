# 03: Sorted-set Item editing

**What to build:** A user viewing a sorted-set Key can change a member's score, rename a member keeping its score, delete a member and add a member with a score, using the route and row UI from ticket 01. See spec: `.scratch/item-editing/spec.md`.

**Blocked by:** 01: Hash Item editing

**Status:** ready-for-agent

- [ ] Edit score is `ZADD`; rename is `ZREM`+`ZADD` with the old score in one MULTI; delete is `ZREM`; add is `ZADD`
- [ ] Row Edit/Delete and "Add member" in the Key actions row, with the same guard, confirm and last-Item behavior as hash
- [ ] TTL unchanged after every op
- [ ] HTTP tests: score change, rename keeps score, remove, add, TTL, last-Item delete
