# Dashboard

The Dashboard shows combined totals and one card for each instance.

## Instance Cards

| Stat | Description |
|---|---|
| Queries | DNS queries in the Pi-hole summary |
| Blocked | Blocked queries |
| Block rate | Percentage of blocked queries |
| Domains | Domains on the blocklist |

The status dot shows online, offline or unknown. An instance is marked offline after two failed refreshes in a row. An offline card shows the error message.

## Blocking for One Instance

The switch on a card turns blocking on or off for that instance. Off means indefinitely.

## Blocking for All Instances

- **Enable All** turns blocking on.
- **Disable All** opens a dialog. Choose indefinitely, 30 s, 1, 5, 10 or 30 min, or 1 h.

Both actions skip instances that are offline and include those with unknown status. The dialog shows how many instances it acts on. The message afterwards reports the real result: how many instances succeeded, which failed and why, and which were skipped.

## Totals

The top row shows queries, blocked queries, block rate, domains in lists, online instances and unique clients. Domains and clients are sums. A domain or client that two instances know counts twice.

## Refreshing

Orbital refreshes at the **Poll Interval** from Settings (default 30 seconds). Use **Refresh** in the header to refresh now.
