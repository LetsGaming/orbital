# Testing

Orbital uses Vitest, Vue Test Utils and the happy-dom environment.

## Commands

```bash
pnpm test
pnpm test:watch
pnpm test:coverage
pnpm exec vitest run src/tests/unit/syncService.test.ts
pnpm typecheck
pnpm lint
```

## Layout

| Folder | Content |
|---|---|
| `src/tests/unit` | Services, stores, composables |
| `src/tests/components` | Views and components |
| `src/tests/integration` | Several instances, router |
| `src/tests/setup.ts` | Shared setup |

## Setup File

`setup.ts` stubs the Ionic components, replaces `localStorage`, `sessionStorage` and the clipboard, and clears them before each test.

## Rules

- No test contacts a real host. Mock `@/services/piholeApi` or the `axios` layer.
- Create a new Pinia instance for each test.
