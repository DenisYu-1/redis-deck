# Item editing on the Keys page

## Problem Statement

After the v2 redesign, a user viewing a hash, list, set or sorted set Key can no longer change it. Only string values can be edited, and only hash fields and zset members can be added. The user cannot fix a wrong list element, change a hash value, change a zset score, or remove an Item. The redesign spec lists only these kept operations and does not say the rest were dropped on purpose, so this is a regression.

## Solution

Restore per-Item editing for hash, list, set and sorted-set Keys. Each Item row offers Edit and Delete. Each type's header actions offer "Add" (field, item or member). Stream and ReJSON stay read-only. All writes go through the write guard, so Read-only and Confirm-writes Connections behave as for every other write.

## User Stories

1. As a user, I want to edit the value of a hash field, so that I can correct data without deleting the Key.
2. As a user, I want to rename a hash field, so that I can fix a typo in a field name.
3. As a user, I want to delete a hash field, so that I can remove stale data.
4. As a user, I want to add a hash field, so that I can extend a hash (kept from today).
5. As a user, I want to edit a list Item, so that I can correct an element in place.
6. As a user, I want to append an Item to a list, so that I can add data.
7. As a user, I want to delete a list Item, so that I can remove a bad element.
8. As a user, I want to edit a set member, so that I can fix its text.
9. As a user, I want to add a set member, so that I can grow a set.
10. As a user, I want to delete a set member, so that I can remove it.
11. As a user, I want to change a zset member's score, so that I can re-rank it.
12. As a user, I want to rename a zset member, so that I can fix its text and keep its score.
13. As a user, I want to delete a zset member, so that I can remove it.
14. As a user, I want to add a zset member with a score, so that I can grow the set (kept from today).
15. As a user, I want to edit a string value, so that I can fix it (kept from today).
16. As a user, I want Edit and Delete icons to show on row hover, so that the table stays uncluttered.
17. As a user on a Read-only Connection, I want the icons disabled with the usual read-only tooltip, so that I know why I cannot write.
18. As a user on a Confirm-writes Connection, I want to type the Connection name before an Item write goes through, so that I do not write by accident.
19. As a user, I want a confirm dialog before deleting an Item, so that I do not delete by mistake.
20. As a user, I want a warning when I delete the last Item, so that I know the Key will disappear.
21. As a user, I want a clear "list changed, reload" error when a list changed since I loaded it, so that I do not overwrite the wrong element.
22. As a user, I want the Key's TTL left alone when I edit an Item, so that expiry is not lost.
23. As a user, I want the view to refresh and a success toast after each write, so that I see the result.
24. As a user, I want stream and ReJSON Keys to stay read-only, so that I do not corrupt them.
25. As a user on a clustered Connection, I want Item edits to work like on a standalone one, so that topology does not matter.
26. As an AI-access administrator, I want Item writes to need no new AI tool, so that AI clients get no extra write surface.

## Implementation Decisions

- New guarded write endpoint `POST /keys/:key/items` with `op` of `set`, `add` or `remove`, and a body shaped by the Key's type. The route reads the type itself; the client never builds Redis commands.
- Commands per type:
  - hash: `HSET` / `HDEL`. Rename is `HDEL` + `HSET` in one MULTI.
  - list: `LSET` by index, `RPUSH` (append only; no head option for now), `LREM`.
  - set: `SADD` / `SREM`. Edit is `SREM` + `SADD` in one MULTI.
  - zset: `ZADD` / `ZREM`. Rename is `ZREM` + `ZADD` with the old score in one MULTI. Edit score is `ZADD`.
- List safety: `LSET` and `LREM` take the index and the old value. The backend checks `LINDEX` equals the old value before writing, else returns 409 "list changed, reload".
- Item ops never change TTL, and the add modals have no TTL input.
- Cluster: every op is single-Key, so on clustered Connections it runs through `redis-cli` like other Key writes (ADR 0002). MULTI blocks go in one stdin session to the owning Node.
- Write guard applies unchanged: Read-only 403, Confirm-writes 428.
- UI: per-row Edit/Delete icons in the value table, disabled on Read-only. Edit uses the existing form modal. Add buttons sit in the Key actions row next to the existing ones. Delete uses a confirm dialog, with an extra warning on the last Item.
- Glossary: **Item** added (one entry of a hash, list, set or zset; not "row").
- Docs: update the v2 redesign spec's "Kept operations" list.
- No ADR: easy to reverse, no real trade-off.

## Testing Decisions

- One seam: HTTP tests of `POST /keys/:key/items` against a real Redis, in the existing route test area. Test external behavior only (reply status, resulting Key contents, TTL), not keyStore internals.
- Cases: every op for each of hash, list, set, zset; hash/set/zset rename; list 409 on a stale old value; TTL unchanged after each op; 403 on a Read-only Connection; 428 on Confirm-writes without the name; removing the last Item deletes the Key.
- Prior art: existing route and service tests that use `test:*` keys cleaned up per-test, and the existing guard tests.
- No client tests; the repo has none for the Keys page.

## Out of Scope

- Editing stream and ReJSON values.
- List head insert (`LPUSH`) and insert-at-position.
- TTL changes inside Item modals (Set TTL stays a Key action).
- New AI tools, Console commands or Workflows.
- Bulk Item edits.

## Further Notes

- The list view shows the first `LIST_PREVIEW` Items from the head, so view indexes are true list indexes.
- Old per-Item editing lived in the removed `keysManager` plugin UI (removed in the legacy-runtime cleanup); it is not being restored as it was.
