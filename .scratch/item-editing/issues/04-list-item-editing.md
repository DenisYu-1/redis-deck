# 04: List Item editing with stale-index safety

**What to build:** A user viewing a list Key can edit an Item in place, append an Item and delete an Item. If the list changed since it was loaded, the write is refused with a clear "list changed, reload" error instead of overwriting the wrong element. See spec: `.scratch/item-editing/spec.md`.

**Blocked by:** 01: Hash Item editing

**Status:** ready-for-agent

- [ ] Edit is `LSET` by index, append is `RPUSH` (tail only), delete is `LREM`
- [ ] `LSET`/`LREM` carry the index and old value; the backend checks `LINDEX` equals the old value first, else 409 "list changed, reload"; the UI shows that error
- [ ] On a cluster the check and write go to the owning Node in one stdin session
- [ ] Row Edit/Delete and "Add item" in the Key actions row, with the same guard, confirm and last-Item behavior as hash
- [ ] TTL unchanged after every op
- [ ] HTTP tests: edit, append, delete, 409 on stale old value, TTL, last-Item delete
