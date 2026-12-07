# Query Log

The Query Log shows recent DNS queries.

## Toolbar

| Control | Options |
|---|---|
| Instance | All instances, or one instance |
| Status | All, Blocked, Allowed, Cached |
| Search | Domain name or client IP |
| Fetch count | 50, 100 (default), 200 or 500 entries for each instance |

**All Instances** leaves out instances that are offline. A Pi-hole v5 entry is never read. If you select one, the page says that v5 is not supported.

The status filter and the search apply to the fetched entries only. The table shows 50 entries on each page.

## Columns

| Column | Description |
|---|---|
| Time | Query time |
| Domain | Queried name |
| Client | Client IP address |
| Type | DNS record type |
| Status | Status that Pi-hole reports, for example GRAVITY or FORWARDED |
| Actions | Buttons for the row |

## Row Actions

- A blocked entry has a **Whitelist domain** button. It adds the domain to the exact allowlist.
- Any other entry has a **Blacklist domain** button. It adds the domain to the exact blocklist.
- **Copy domain** copies the name to the clipboard.

Whitelist and blacklist act at once on the instance that logged the query.

## Live and Pause

The log reloads at the **Query Log Refresh** interval from Settings (default 5 seconds). **Pause** stops it, **Resume** starts it again. **Clear** empties the view. It does not delete anything on the Pi-hole.

## Sorting

The newest entry is first by default. Click a column header to sort ascending, click again for descending, and a third time to remove it. Click more headers to add more sort levels. The pills above the table show the levels. Use the × on a pill, or **Clear sort**.
