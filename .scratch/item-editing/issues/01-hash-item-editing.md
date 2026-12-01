# 01: Hash Item editing (shared route, guard and UI)

**What to build:** A user viewing a hash Key can edit a field's value, rename a field, delete a field and add a field. Each Item row shows Edit and Delete icons on hover. This ticket also lays the shared pieces the other types reuse: the guarded `POST /keys/:key/items` endpoint (`op` of `set`, `add`, `remove`; the route reads the Key's type itself), the cluster path through `redis-cli`, and the Item row actions in the value table. See spec: `.scratch/item-editing/spec.md`.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Hash set/add/remove work; rename is `HDEL`+`HSET` in one MULTI (one stdin session to the owning Node on cluster)
- [ ] Write guard applies: 403 on Read-only, 428 on Confirm-writes without the Connection name
- [ ] TTL unchanged after every op; the add modal has no TTL input
- [ ] Removing the last Item deletes the Key
- [ ] Edit/Delete icons show on row hover; disabled with the usual read-only tooltip on Read-only Connections
- [ ] Edit uses the existing form modal; Delete uses a confirm dialog with an extra warning on the last Item
- [ ] View refreshes and a success toast shows after each write
- [ ] "Add field" sits in the Key actions row
- [ ] **Item** added to `GLOSSARY.md` (one entry of a hash, list, set or zset; not "row")
- [ ] HTTP tests against real Redis in the existing route test area: all hash ops, rename, TTL, 403, 428, last-Item delete
