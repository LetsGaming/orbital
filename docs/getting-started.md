# Getting Started

Orbital manages several Pi-hole instances from one page. It has no backend and no account. Your browser calls each Pi-hole directly, without a proxy.

## Requirements

- Pi-hole **v6**. Pi-hole v5 is not supported.
- The Pi-hole URL must be reachable from your browser.
- The Pi-hole web password.

## Setup

1. Open **Settings** in the sidebar.
2. Click **Add Instance**.
3. Enter the name, the URL and the web password.
4. Click **Test Connection**.
5. Click **Add Instance**.

## URL Format

Use the base URL without `/admin`:

```
http://192.168.1.100
http://pi.hole:8080
https://pihole.home.arpa
```

## Settings

| Setting | Values | Effect |
|---|---|---|
| Poll Interval | 15 s, 30 s (default), 1 min, 5 min | How often Orbital reads status and totals |
| Query Log Refresh | 3 s, 5 s (default), 10 s, 30 s | How often the live query log reloads |
| Default Disable Duration | Indefinite (default), 5, 10, 30 min, 1 h | Preselected in the **Disable All** dialog |

A change takes effect at once.

Each instance has **Test**, **Edit** and **Remove** buttons. Remove asks first. **Clear All Data** asks first, then removes all instances, ends their sessions and resets the settings.

## Export and Import

**Export Config** writes your instances and settings to a JSON file. The file contains your passwords in plain text. Orbital warns you before the download. Keep the file private.

**Import Config** checks the whole file first. If one entry is invalid, nothing is imported. Each instance needs a name, a password field and an `http` or `https` URL. A hand-written entry also needs `"apiVersion": "v6"`, otherwise it is flagged as a v5 entry. An instance with a URL that you already have is skipped. Valid settings in the file replace your current settings.

## Entries from Pi-hole v5

Orbital keeps old v5 entries but flags them. A flagged entry shows as offline, and its old API token is never sent. To use it, upgrade that Pi-hole to v6, then edit the entry and enter the web password.

## Data Storage

Your browser stores instances (with passwords, in plain text) and settings in `localStorage`. Login session IDs are in `sessionStorage`. Passwords go only to the Pi-hole URL that you entered.

The page itself loads its fonts from Google Fonts.
