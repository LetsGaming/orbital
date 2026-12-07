# Block Lists

Manage the adlists and domain lists of one instance. Use the tab bar at the top to choose the instance. Changes go directly to that Pi-hole.

To copy lists between instances, see the Sync page.

## Adlists

Adlists are remote blocklists that Pi-hole downloads during a gravity update. This tab shows block-type adlists only. Enter a URL and an optional comment, then click **Add**. The quick-add buttons fill in the URL of a popular list. You still click **Add**.

## Domain Lists

| Tab | Effect |
|---|---|
| Blacklist | Blocks exact domains |
| Whitelist | Allows exact domains |
| Regex Block | Blocks domains that match a regular expression |
| Regex Allow | Allows domains that match a regular expression |

Examples:

```
(^|\.)example\.com$
tracker
```

The first matches `example.com` and its subdomains. The second matches any domain that contains "tracker".

## Removing Entries

Every removal asks first and names the entry, the list and the instance. There is no undo. If the instance was changed or removed while the question was open, nothing is removed.

## Update Gravity

Click **Update Gravity** on the Adlists tab after you add or remove adlists. Orbital waits for Pi-hole to finish, for up to 120 seconds. The button shows **Updating...** during this time. Domain list changes do not need a gravity update.
