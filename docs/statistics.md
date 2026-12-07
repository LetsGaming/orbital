# Statistics

Choose one instance or **All Instances** in the page header. All Instances is the default when you have more than one.

## Cards

| Card | Description |
|---|---|
| Queries Today | DNS queries in the Pi-hole summary |
| Blocked Today | Blocked queries |
| Block Rate | Percentage of blocked queries |
| Domains Blocked | Domains on the blocklist (named **Domains in Lists** for all instances) |
| Unique Clients | Active clients |
| Queries Cached | Queries answered from the cache |

## Chart and Top Lists

The chart shows total and blocked queries over the last 24 hours. Below it are the top 10 queried domains, blocked domains and clients.

The chart and the top lists load when the page opens and when you change the selection. The cards also follow the **Poll Interval**.

## All Instances

- The cards are sums. A client or list domain that two instances know counts twice.
- The chart adds the values of each time slot.
- The top lists merge the top 10 of each instance, so the order can be approximate.
- Offline instances are left out of the chart and the top lists. Their last known totals can remain in the cards.
