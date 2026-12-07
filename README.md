# Orbital: Pi-hole Manager

A web dashboard for several Pi-hole v6 instances, built with Vue 3, Ionic, Pinia and Vite.

## Quick Start

```bash
git clone https://github.com/LetsGaming/orbital.git
cd orbital
pnpm install
pnpm dev             # http://localhost:5173
```

Open **Settings** and add your first Pi-hole (URL and web password).

## Docker

```bash
curl -O https://raw.githubusercontent.com/LetsGaming/orbital/main/compose.yaml
docker compose up -d   # http://<host>:8090
```

Details: [Deployment](docs/deployment.md).

## Features

- Dashboard for all instances, with blocking control for one or all
- Query log with filters, and block or allow from an entry
- Adlists, exact and regex domain lists, gravity update
- Sync between instances, with preview before apply
- Statistics with a 24 hour chart, top domains and top clients
- Hardware view: CPU, memory, temperature, uptime and versions
- Config export and import

There is no backend and no account. The browser calls each Pi-hole directly and stores your settings locally.

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Development server on localhost |
| `pnpm build` | Type check, then production build to `dist/` |
| `pnpm preview` | Serve the build locally |
| `pnpm test` | Run the tests |
| `pnpm test:watch` | Tests in watch mode |
| `pnpm test:coverage` | Coverage report in `coverage/` |
| `pnpm typecheck` | Type check only |
| `pnpm lint` | ESLint |
| `pnpm lint:fix` | ESLint with fixes |

## Requirements

- Pi-hole v6. Pi-hole v5 is not supported.
- The browser must reach each Pi-hole URL. See [Deployment](./docs/deployment.md).

## Documentation

| Doc | Contents |
|---|---|
| [Getting Started](./docs/getting-started.md) | Setup, settings, export and import |
| [Sync](./docs/sync.md) | Merge, overwrite, preview |
| [Deployment](./docs/deployment.md) | Build, hosting, browser limits |
| [API Compatibility](./docs/api-compatibility.md) | Endpoints and sessions |
| [Architecture](./docs/architecture.md) | Files, state, storage |
| [Testing](./docs/testing.md) | Tests |
| [Troubleshooting](./docs/troubleshooting.md) | Common problems |

## License

[MIT](./LICENSE)
