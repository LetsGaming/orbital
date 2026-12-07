# Hardware

The Hardware page shows system data for each instance. It reads the Pi-hole API only. It refreshes every 15 seconds.

## Metrics

| Metric | Note |
|---|---|
| CPU load | Percentage, with the core count |
| CPU temperature | Shown only if Pi-hole reports a sensor value |
| Memory usage | Percentage, used and total |
| Uptime | |
| Hostname | |
| Versions | Pi-hole, FTL and web interface |
| Domains blocked | |
| Gravity updated | Date of the last gravity update |

Disk usage and IP address are not shown.

A card for a Pi-hole v5 entry shows that v5 is not supported.

A value that Pi-hole does not report is hidden. VMs and containers often have no temperature sensor.

## Colors

| Value | Normal | Warning | Critical |
|---|---|---|---|
| CPU load and memory | below 70% | 70% to 89% | 90% and more |
| CPU temperature | below 60 °C | 60 to 74 °C | 75 °C and more |
