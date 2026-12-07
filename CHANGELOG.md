# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [3.0.0] - 2026-12-08

### Added

- Sync preview: Sync shows additions, updates and removals before you apply them.
- Confirmation before you remove an adlist or a domain.
- Paging in the query log.
- Backup of damaged instance data in browser storage.
- Keyboard support for sortable headers, and labels for icon buttons.
- MIT license.
- Docker image (`ghcr.io/letsgaming/orbital`, amd64 and arm64) and `compose.yaml`.

### Changed

- The project name is now Orbital.
- Sync in merge mode only adds entries. It reads the lists again before it writes, and keeps the enabled state.
- App settings take effect, and config import validates the file.
- Bulk blocking shows the number of target instances and reports the real results.
- The app uses system fonts.
- `pnpm build` checks types and then builds with Vite.

### Removed

- **Breaking:** Pi-hole v5 support. Update each Pi-hole to v6, then enter its web password.
- **Breaking:** The third-party CORS proxy and the development proxy. The browser calls each Pi-hole directly.
- Suggested adlists that came from remote sources.
- Disk usage and IP address in the hardware view.
- The query log limit setting.

### Fixed

- Correct Pi-hole v6 endpoints for adlists, query count and temperature.
- Concurrent requests share one login, and a connection test never reuses a session.
- A cached session is used only with the URL that created it.
- Sync never deletes entries after a failed read, and verifies its writes.
- Views stay on the selected instance, and late statistics responses are ignored.
- Incomplete stored instances are kept.
- "Clear all" also removes unreadable stored data.
- Gravity update reports when it is finished.

### Security

- Login and API errors no longer show the password or raw server data.
- No requests to third-party proxies or to Google Fonts.

## [2.0.0] - 2026-12-04

First documented state.

### Added

- Management of several Pi-hole instances (v5 and v6) from one dashboard.
- Live query log with filters, pause, and block or allow actions.
- Blocking control for all instances, with an optional timer.
- Block list management: adlists, blacklist, whitelist, regex lists, and gravity update.
- Statistics and hardware monitor views.
- Sync between instances.
- Settings with connection test, export, and import. Data stays in the browser.
