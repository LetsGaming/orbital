# Architecture

Orbital is a Vue 3, Ionic and Pinia single-page app, built with Vite. It has no backend. The browser calls each Pi-hole directly.

## File Structure

```
docs/                        Markdown files, shown on the Documentation page
src/
  assets/global.css          Design tokens, themes, shared classes
  components/                blocklists, dashboard, hardware, querylog,
                             settings, statistics, ui, ToastContainer
  composables/
    useAppSettings.ts        App settings, stored and validated
    useBlockingControl.ts    Blocking actions with result messages
    useClipboard.ts
    useFormatting.ts         Number and date formats, severity colors
    useMultiSort.ts          Sorting with several levels
  router/index.ts
  services/
    piholeApi.ts             Pi-hole v6 API client and sessions
    syncService.ts           Sync plan and apply
    configFile.ts            Checks an imported config
    hardwareService.ts       Hardware data
  stores/
    instanceStore.ts         Instances, status, polling, blocking
    notificationStore.ts
  tests/                     components, integration, unit, setup.ts
  types/
  views/                     Dashboard, Statistics, QueryLog, BlockLists,
                             Sync, Hardware, Settings, Docs
```

## Components

Components use the Options API (`defineComponent`).

## State

`instanceStore` holds all instance data.

- `App.vue` calls `_boot()` once. It loads the stored instances, refreshes them and starts polling.
- Polling restarts when the poll interval changes.
- Only one summary request per instance runs at a time.
- While a blocking change is in flight, a poll does not overwrite the blocking status.
- An instance is marked offline after two failed refreshes in a row.

## Sync

`planSync` only reads and returns the changes for each target. `applySync` writes a plan. `SyncView` reads a fresh plan before it applies and stops if it differs from the preview.

## Storage

| Key | Storage | Content |
|---|---|---|
| `orbital_instances` | `localStorage` | Instances with passwords |
| `orbital_instances_corrupt` | `localStorage` | Copy of a damaged `orbital_instances` value, with passwords |
| `orbital_app_settings` | `localStorage` | App settings |
| `orbital_theme` | `localStorage` | `dark` (default) or `light` |
| `orbital_v6sid_` prefix | `sessionStorage` | Session IDs |

## Documentation Page

`DocsView.vue` bundles `docs/*.md` at build time with `import.meta.glob`.

Files named `audit-*.md` are excluded.

A small built-in renderer converts the Markdown. It shows links as plain text.

To add a page, create the file in `docs/` and add it to `DOC_SECTIONS` in `DocsView.vue`.
