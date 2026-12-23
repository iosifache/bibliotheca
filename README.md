<p align="center"><img src="public/bibliotheca.svg" width="104" alt="Bibliotheca"></p>

# Bibliotheca

**Give an AI agent a place to publish work you can open in a browser.** Bibliotheca is a single-owner, self-hosted artifact server. Publish a report from an MCP client, review it with a guest, then replace the file without changing the link or losing the conversation. One process and one data directory are enough.

## Features

- Publish self-contained HTML, Markdown, PNG, JPEG and PDF files from the web UI, CLI or MCP. New artifacts are private.
- Search titles, slugs and text, organize folders and retrieve previous revisions.
- Share revocable links with optional guest comments. A link follows replacements, so check new content before replacing a shared file.
- Preview HTML in a sandbox, escape raw HTML in Markdown and download PDFs. A separate content hostname enables interactive HTML and text annotations.

**Out of scope** is multi-user account management, arbitrary server-side code execution, remote URL imports, multi-file websites and package registries.

## Setup

Set a unique `ADMIN_PASSWORD` for the first start. After signing in, use **Access settings** to change it and create tokens. Remove the bootstrap password from the environment after setup. Changing it there later has no effect.

### Docker Compose

From the repository root with Docker Compose v2 installed:

```sh
cp .env.example .env
# Replace ADMIN_PASSWORD in .env, for example with the output of openssl rand -hex 24
docker compose up -d --build
docker compose ps
```

Open [localhost:3000](http://localhost:3000). Compose builds locally and binds to loopback. To use a published image, authenticate to GHCR, set `ARTIFACT_IMAGE=ghcr.io/iosifache/bibliotheca:latest` in `.env`, then run `docker compose pull && docker compose up -d --no-build`. Pin a version for predictable upgrades.

### Standalone

Extract the archive for Linux or macOS (amd64 or arm64) or Windows (amd64). The executable includes the UI, runtime and SQLite. Linux builds require glibc, libstdc++ and libatomic (on Debian or Ubuntu, install `libstdc++6 libatomic1` if missing). Until a release is available, use a Build workflow artifact or build from source below.

```bash
read -rs -p 'Initial admin password: ' ADMIN_PASSWORD
export ADMIN_PASSWORD
./bibliotheca serve --port 3000 --data-dir ./data
```

On Windows use `bibliotheca.exe`. The default listener is `127.0.0.1`. Set `--host` to bind elsewhere and `ADMIN_ORIGIN` to the exact browser origin, including any nonstandard port. Only Compose reads `.env` automatically.

## CLI and MCP

Create a named token under **Access settings**. Copy it immediately. The server stores only its digest. Each token can read, publish, rename and replace artifacts, including shared ones. Revoke it separately when retiring a client.

```bash
export BIBLIOTHECA_URL=http://localhost:3000
read -rs -p 'Access token: ' BIBLIOTHECA_TOKEN
export BIBLIOTHECA_TOKEN
bibliotheca publish report.html --title "Weekly report" --slug weekly
bibliotheca list --search weekly
bibliotheca replace ID updated.html
bibliotheca get ID --revision 1 --output original.html
```

Replace `ID` with the returned artifact ID. Use `--help` for options. For MCP, copy the JSON from Access settings or configure a Streamable HTTP client with the following settings. Substitute the token using your client's secret store.

```json
{
  "mcpServers": {
    "bibliotheca": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

Tools include `list`, `get`, `get_metadata`, `rename`, `publish`, `prepare_upload`, `prepare_replace` and `get_upload_status`. For larger files, the executor sends bytes to the returned same-origin URL within an hour using `PUT`, `Content-Type: application/octet-stream`, the exact content length and the preparing client's bearer header. Keep credentials out of prompts and logs. Sharing and deletion stay in the owner UI.

## HTTP, TLS and reverse proxies

**Bibliotheca listens on HTTP. You supply the reverse proxy, TLS certificate and renewal.** Plain HTTP works without a proxy. Use it only on loopback or a trusted isolated network since credentials and files travel in cleartext. For internet access terminate HTTPS at the proxy and keep the backend private.

For interactive previews, route both hostnames to the same process. Use distinct hostnames, not two ports on the same hostname. Omit `CONTENT_ORIGIN` for a single origin with scripts disabled in artifact frames. HTTPS origins enable secure cookies. Both origins must use the same scheme.

```dotenv
ADMIN_ORIGIN=https://library.example.com
CONTENT_ORIGIN=https://files.example.com
TRUST_PROXY=true
```

**Nginx Proxy Manager.** Create a Proxy Host for each domain. Forward over HTTP to port 3000, select or request the certificate and enable Force SSL. For a containerized proxy, attach it to the Compose network and use `bibliotheca` as the upstream hostname. Loopback inside the proxy container points back to the proxy itself. Set `client_max_body_size 40m;` and `proxy_buffering off;` under Advanced.

**Stock nginx.** With nginx on the same host and a certificate covering both names, add this server block. Adjust certificate paths and reload after `nginx -t`.

```nginx
server {
    listen 443 ssl;
    server_name library.example.com files.example.com;
    ssl_certificate /etc/nginx/tls/fullchain.pem;
    ssl_certificate_key /etc/nginx/tls/privkey.pem;
    client_max_body_size 40m;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_buffering off;
    }
}
```

## Configuration and backups

See [.env.example](.env.example) for quotas and session durations. Defaults are 25 MiB per file and 1 GiB for files including revisions. Set `HOST_PORT` and the matching origin for a different Compose port. Enable `TRUST_PROXY` only behind a trusted proxy that overwrites forwarding headers. Check `GET /healthz` on either configured host.

Stop the server and copy the **entire** data directory (Compose volume mounted at `/data`). Keep the SQLite database, files and generated `share.key` together. Protect backups like credentials. To restore, put the copy into an empty volume with the same ownership, start the corresponding version and verify a file and share link.

Before upgrading, take a stopped backup. Reuse the same volume and origins. Existing deployments must keep their original `SHARE_TOKEN_ENCRYPTION_KEY`. On the first upgrade supply the existing `ADMIN_PASSWORD` and optional `MCP_BEARER_TOKEN` to import them once. Update upload clients to use the bearer header. For rollback restore the pre-upgrade backup with the previous executable.

## Development and releases

Use Node.js 26, npm, Chrome and Gitleaks 8.30+. Run `npm ci && npm run hooks` to enable staged secret scanning. Set `ADMIN_PASSWORD` and run `npm run dev` to build the UI and watch the server. Rebuild UI changes with `npm run build:client`.

```sh
npm run format:check && npm run lint && npm run typecheck
npm test && npm run test:browser
npm run binary && npm run test:binary
```

The executable is in `dist/`. Send focused pull requests with regression tests. Report security concerns privately as described in [SECURITY.md](SECURITY.md).

After checks pass, pushes to main build downloadable archives and the GHCR `latest` image. A `vX.Y.Z` tag matching the package version on main publishes the versioned image and a GitHub release with archives and SHA-256 checksums.

[Apache License 2.0](LICENSE)
