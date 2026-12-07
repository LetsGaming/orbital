# Deployment

Orbital is a static web app. It needs no server code and no proxy.

## Docker

Orbital runs in its own container on any Docker host (amd64 or arm64). Nothing is installed on the Pi-holes.

Download [compose.yaml](https://raw.githubusercontent.com/LetsGaming/orbital/main/compose.yaml), then:

```bash
docker compose up -d
```

Open `http://<host>:8090`.

- **Other port:** `ORBITAL_PORT=9000 docker compose up -d`, or set `ORBITAL_PORT` in a `.env` file next to `compose.yaml`.
- **Update:** `docker compose pull && docker compose up -d`.
- **Own build:** in a clone of the repository, `docker build -t orbital .` and use `image: orbital`.

The container serves plain HTTP and stores nothing. Your instances and passwords stay in your browser.

## Build

You need Node.js (20.19 or later in the 20 line, or 22.12 or later) and pnpm.

```bash
pnpm install
pnpm build
```

`pnpm build` checks the types, then Vite writes the app to `dist/`.

## Host

Serve `dist/` with any static web server.

- Serve it at the **site root**, for example `https://orbital.home.arpa/`. A subfolder does not work.
- Add an SPA fallback: unknown paths must return `index.html`. Without it, a reload on `/dashboard` gives a 404 error.

nginx:

```
server {
  listen 80;
  root /srv/orbital;
  location / {
    try_files $uri $uri/ /index.html;
  }
}
```

Caddy:

```
:80 {
  root * /srv/orbital
  try_files {path} /index.html
  file_server
}
```

Your browser keeps instances and passwords per address (scheme, host and port). If you move Orbital to another address, it starts empty. Use **Export Config** before you change the address, then **Import Config** at the new one.

## Connection to Pi-hole

The browser of each user calls each Pi-hole directly. The web server that hosts Orbital never contacts a Pi-hole.

- **CORS:** Pi-hole v6 allows cross-origin requests by default. If you changed its response headers, or a reverse proxy in front of it removes them, the browser blocks the requests.
- **Mixed content:** an app served over HTTPS cannot call a Pi-hole over HTTP. Serve Orbital over HTTP, or give every Pi-hole an HTTPS URL with a certificate that the browser trusts.
- **Local network:** some browsers ask for permission, or refuse, when a public web site calls a local address. Host Orbital in your own network.

The copy buttons need HTTPS or `localhost`, because browsers limit clipboard access.

## Local Use

`pnpm dev` starts the development server. It listens on `localhost` only. `pnpm preview` serves the built `dist/` folder locally. Neither is meant as a production server.

## Security

Passwords are stored in plain text in the browser. Use Orbital only on devices that you trust, and do not host other apps on the same origin.
