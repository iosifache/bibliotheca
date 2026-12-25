<p align="center"><img src="src/client/public/bibliotheca.svg" width="104" alt="Bibliotheca"></p>

# Bibliotheca

**Publish artifacts from your terminal or AI agent. Share a link. Collect feedback.**

Bibliotheca is a lightweight, self-hosted artifact server for HTML, Markdown, images and PDFs. Share interactive reports, prototypes and documents, and keep the same link across revisions.

**One container. One data directory.**

- **Simple deployment.** Run a single Docker container or standalone executable.
- **Local storage.** Your entire library lives in one directory on a local or mounted filesystem.
- **No external services.** No database server, Redis, object storage or background workers to manage.
- **Agent-friendly.** Publish and manage artifacts through the web UI, CLI or MCP.

[![Build workflow](demo/assets/build.svg)](.github/workflows/build.yml)
[![Releases](demo/assets/releases.svg)](https://github.com/iosifache/bibliotheca/releases)
[![License](https://img.shields.io/badge/license-Apache_2.0-blue)](LICENSE)

**[Try the offline demo](#read-only-demo)** · [Standalone executable](#standalone-executable) · [Docker Compose](#docker-compose) · [CLI and MCP](#cli-and-mcp)

[![A guest reviews an agent-published report and sees the revision through the original link](demo/assets/demo.webp)](demo/assets/demo.mp4)

## Read-only demo

Open `index.html` from the `bibliotheca-demo` artifact of a [Static demo run](https://github.com/iosifache/bibliotheca/actions/workflows/demo.yml). Select **Sign in** with the prefilled demo password (`bibliotheca-demo`). The demo runs entirely in your browser. Refresh to start over.

<details>
<summary>Build the offline demo from source with Node.js 26</summary>

```sh
npm ci
npm run build:demo
```

Open `dist/demo/index.html` in your browser.

</details>

- [Inside a language model](demo/examples/llm.html) · Select a token to explore attention, then change the output temperature.
- [How TLS 1.3 works](demo/examples/tls.html) · Follow a browser and server through a handshake.
- [Two catches, one flight](demo/examples/flight-16.md) · Switch between drafts of the SpaceX report and open the sample comments.

The video shows how a guest can reopen the original link after the owner updates the report.

## Features

- Publish self-contained HTML, Markdown, PNG, JPEG and PDF files from the web UI, CLI or MCP. New artifacts are private.
- Search titles, slugs and text, organize folders and retrieve previous revisions.
- Share revocable links with optional guest comments. A link follows replacements, so check new content before replacing a shared file.
- Preview HTML in a sandbox, escape raw HTML in Markdown and download PDFs. A separate content hostname enables interactive HTML and text annotations.

**Out of scope** is multi-user account management, arbitrary server-side code execution, remote URL imports, multi-file websites and package registries.

## Setup

Bibliotheca stores metadata in embedded SQLite and artifact files on the filesystem. With Docker, mount a volume or host directory at `/data` to keep your library across container updates. The included Compose file mounts a named volume there by default.

Choose one installation method. Set a unique `ADMIN_PASSWORD` on first start. After signing in, remove it from the environment and use **Access settings** to change it.

### Standalone executable

Extract a [release archive](https://github.com/iosifache/bibliotheca/releases) or a [Build workflow artifact](https://github.com/iosifache/bibliotheca/actions/workflows/build.yml). The executable includes the UI, runtime and SQLite.

**Linux and macOS** · amd64 or arm64, using Bash

```bash
./bibliotheca version
read -rs -p 'Initial admin password: ' ADMIN_PASSWORD
export ADMIN_PASSWORD
./bibliotheca serve --port 3000 --data-dir ./data
```

Linux requires glibc, libstdc++ and libatomic. On Debian or Ubuntu, install `libstdc++6 libatomic1` if missing.

<details>
<summary>Windows · amd64, using PowerShell 7</summary>

```powershell
.\bibliotheca.exe version
$env:ADMIN_PASSWORD = Read-Host "Initial admin password" -MaskInput
.\bibliotheca.exe serve --port 3000 --data-dir .\data
```

</details>

The server binds to `127.0.0.1` by default. To listen elsewhere, set `--host` and match `ADMIN_ORIGIN` to the browser origin, including any nonstandard port. Only Compose reads `.env` automatically.

### Docker Compose

From the repository root, create a configuration file and generate a password.

```sh
cp .env.example .env
openssl rand -hex 24
```

Set `ADMIN_PASSWORD` in `.env` to the generated value, then start with Compose v2.

```sh
docker compose up -d --build
docker compose ps
```

<details>
<summary>Use a published GHCR image instead of building locally</summary>

Authenticate to GHCR if required and set `ARTIFACT_IMAGE=ghcr.io/iosifache/bibliotheca:latest` in `.env`. Pin a version for predictable upgrades.

```sh
docker compose pull
docker compose up -d --no-build
```

</details>

### Check the server

Open [localhost:3000](http://localhost:3000) or check the health endpoint from a second terminal.

```sh
curl -fsS http://localhost:3000/healthz
```

Interactive HTML requires a [separate content hostname](#http-tls-and-reverse-proxies).

## CLI and MCP

Create one token per client under **Access settings**. Copy it immediately. Bibliotheca stores only its digest. Revoke the token when you retire the client.

> [!IMPORTANT]
> A token can read, publish, rename and replace artifacts. Anyone with an active share link sees the replacement. Only the owner can enable sharing or delete files in the UI.

### Publish from the CLI

Run these Bash commands from the checkout with `bibliotheca` on your path.

**Connect to the server**

```bash
export BIBLIOTHECA_URL=http://localhost:3000
read -rs -p 'Access token: ' BIBLIOTHECA_TOKEN
export BIBLIOTHECA_TOKEN
```

**Publish the [sample report](demo/examples/flight-16.md) privately**

```bash
bibliotheca publish demo/examples/flight-16.md \
  --title "Two catches, one flight" --slug flight-16
```

**Retrieve the first revision** · Enter the `artifactId` returned by `publish`.

```bash
bibliotheca list --search flight-16
read -r -p 'Artifact ID: ' id
bibliotheca get "$id" --revision 1 --output original.md
```

**Update the same link** · Edit `original.md`, then publish the correction.

```bash
bibliotheca replace "$id" original.md
```

### Connect an MCP client

Copy the Streamable HTTP configuration from **Access settings**. Store the token in your client's secret store and keep it out of prompts and logs.

<details>
<summary>Example MCP configuration</summary>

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

</details>

<details>
<summary>MCP tools and large uploads</summary>

- Find and inspect files with `list`, `get` and `get_metadata`.
- Publish or rename with `publish` and `rename`.
- For large files, use `prepare_upload` or `prepare_replace` and check progress with `get_upload_status`.

Send the bytes within an hour by `PUT` to the returned same-origin URL. Include `Content-Type: application/octet-stream`, the exact content length and the preparing client's bearer header.

</details>

## HTTP, TLS and reverse proxies

**Bibliotheca listens on HTTP. You supply the reverse proxy, TLS certificate and renewal.** Plain HTTP works without a proxy. Use it only on loopback or a trusted isolated network since credentials and files travel in cleartext. For internet access terminate HTTPS at the proxy and keep the backend private.

For interactive previews, route both hostnames to the same process. Use distinct hostnames, not two ports on the same hostname. Omit `CONTENT_ORIGIN` for a single origin with scripts disabled in artifact frames. HTTPS origins enable secure cookies. Both origins must use the same scheme.

```dotenv
ADMIN_ORIGIN=https://library.example.com
CONTENT_ORIGIN=https://files.example.com
TRUST_PROXY=true
```

<details>
<summary>Nginx Proxy Manager</summary>

1. Create a Proxy Host for each domain and forward over HTTP to port 3000.
2. For a containerized proxy, join the Compose network and use `bibliotheca` as the upstream hostname. Loopback points to the proxy container itself.
3. Select or request the certificate and enable **Force SSL**.
4. Add these directives under **Advanced**.

```nginx
client_max_body_size 40m;
proxy_buffering off;
```

</details>

<details>
<summary>Stock nginx</summary>

With nginx on the same host and a certificate covering both names, add this server block. Adjust certificate paths and reload after `nginx -t`.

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

</details>

## Configuration and backups

[.env.example](.env.example) lists quotas and session durations. Defaults are 25 MiB per file and 1 GiB total, including revisions. If you change `HOST_PORT`, update the origin too. Enable `TRUST_PROXY` only behind a trusted proxy that overwrites forwarding headers.

- **Back up** — Stop the server and copy the entire data directory (mounted at `/data` in Compose). Keep SQLite, files and `share.key` together. Protect the backup like a credential.
- **Restore** — Copy the backup into an empty volume with the same ownership. Start the matching version and verify a file and a share link.
- **Upgrade** — Back up first and reuse the volume and origins. To roll back, restore the pre-upgrade backup with the previous executable.

<details>
<summary>Migrating from environment-based credentials</summary>

Keep the original `SHARE_TOKEN_ENCRYPTION_KEY`. On the first upgrade, supply the existing `ADMIN_PASSWORD` and optional `MCP_BEARER_TOKEN` for one-time import. Update upload clients to use the bearer header.

</details>

## Development and releases

Use Node.js 26, npm, Chrome and Gitleaks 8.30+. Set `ADMIN_PASSWORD` before starting the development server.

```sh
npm ci
npm run hooks  # Scan staged changes for secrets
npm run dev    # Build the UI and watch the server
```

| Task                                             | Command                                                     |
| ------------------------------------------------ | ----------------------------------------------------------- |
| Rebuild the UI                                   | `npm run build:client`                                      |
| Check formatting and types                       | `npm run format:check && npm run lint && npm run typecheck` |
| Run unit and integration tests                   | `npm test`                                                  |
| Run one layer                                    | `npm run test:unit` or `npm run test:integration`           |
| Run browser tests in Chrome                      | `npm run test:browser`                                      |
| Run a single feature                             | `npm run test:browser -- comments.spec.ts`                  |
| Test the offline demo                            | `npm run test:demo`                                         |
| Build and test the executable in `dist/`         | `npm run binary && npm run test:binary`                     |
| Regenerate the video, animation and social image | `npm run demo:record`                                       |

Browser tests start an isolated server and temporary SQLite database per test. See [browser scenarios](tests/browser), [unit tests](tests/unit) and [integration tests](tests/integration).

Recording requires FFmpeg with H.264 and animated WebP support and uses port 3297. The manual Static demo workflow deploys to Pages only when explicitly selected on a public repository’s `main` branch.

Send focused pull requests with regression tests. Report security concerns privately via [SECURITY.md](.github/SECURITY.md).

After checks pass, pushes to `main` build downloadable archives and the GHCR `latest` image. A `vX.Y.Z` tag matching the package version on `main` publishes the versioned image and a GitHub release with archives and SHA-256 checksums.
