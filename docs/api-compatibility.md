# Pi-hole API Compatibility

## Supported Versions

Orbital supports Pi-hole **v6** only. Pi-hole v5 is not supported. Stored v5 entries are flagged and send nothing.

## Authentication

Orbital sends the web password to `POST /api/auth` and gets a session ID. It sends the ID in the `X-FTL-SID` header.

- The session ID is kept in `sessionStorage` and bound to the instance URL.
- When Pi-hole rejects it with status 401, Orbital logs in again once.
- Editing the URL or password, or removing the instance, ends the session.
- A connection test uses its own session and ends it afterwards.

## Endpoints

| Operation | Request |
|---|---|
| Login, logout | `POST /api/auth`, `DELETE /api/auth` |
| Summary | `GET /api/stats/summary` |
| Blocking status and switch | `GET /api/dns/blocking`, `POST /api/dns/blocking` |
| Query log | `GET /api/queries?length=N` |
| Top domains | `GET /api/stats/top_domains` |
| Top clients | `GET /api/stats/top_clients` |
| History | `GET /api/history` |
| Adlists | `GET /api/lists?type=block`, `POST /api/lists?type=block` |
| Change or remove an adlist | `PUT` or `DELETE /api/lists/{address}?type=block` |
| Domain lists | `GET` and `POST /api/domains/{type}/{kind}` |
| Change or remove a domain | `PUT` or `DELETE /api/domains/{type}/{kind}/{domain}` |
| Local DNS records | `GET /api/config/dns/hosts`, `PUT` or `DELETE /api/config/dns/hosts/{line}` |
| Gravity update | `POST /api/action/gravity` |
| System, sensors, versions | `GET /api/info/system`, `/api/info/sensors`, `/api/info/version` |

`{type}` is `allow` or `deny`. `{kind}` is `exact` or `regex`. Path values are URL encoded.

Requests time out after 10 seconds. A gravity update has 120 seconds.
