<p align="center"><img src="public/bibliotheca.svg" width="104" alt="Bibliotheca"></p>

# Bibliotheca

**Publish a report from your terminal or AI agent. Send one review link.** When you correct the report, your guest can reopen that link and keep the conversation going.

Bibliotheca is a self-hosted artifact server for one owner. Run a single executable or use Docker Compose. New files are private, and one data directory holds the library.

[![Build](https://github.com/iosifache/bibliotheca/actions/workflows/build.yml/badge.svg)](https://github.com/iosifache/bibliotheca/actions/workflows/build.yml)
[![Release](https://github.com/iosifache/bibliotheca/actions/workflows/release.yml/badge.svg)](https://github.com/iosifache/bibliotheca/releases)
[![License](https://img.shields.io/badge/license-Apache_2.0-blue)](LICENSE)

**[Try the offline demo](#read-only-demo)** · [Watch the 30-second tour](assets/demo.mp4) · [Standalone](#standalone) · [Docker Compose](#docker-compose) · [CLI and MCP](#cli-and-mcp)

[![A guest reviews an agent-published report and sees the revision through the original link](assets/demo.webp)](assets/demo.mp4)

## Read-only demo

Download the `bibliotheca-demo` artifact from a successful [Static demo run](https://github.com/iosifache/bibliotheca/actions/workflows/demo.yml), extract it and open `index.html`. Or, with Node.js 26, run `npm ci && npm run build:demo` and open `dist/demo/index.html`. Select **Sign in** with the prefilled demo password (`bibliotheca-demo`). The check runs locally and applies only to the read-only demo. Signing out or refreshing returns you to the login screen.

- [Inside a language model](examples/llm.html) · Select a token to explore attention, then change the output temperature.
- [How TLS 1.3 works](examples/tls.html) · Follow a browser and server through a handshake.
- [Two catches, one flight](examples/flight-16.md) · Switch between drafts of the SpaceX report and open the sample comments.

The demo uses fixed examples. The video also shows the live server publishing, sharing, replacing and revoking access.

## Features

- Publish self-contained HTML, Markdown, PNG, JPEG and PDF files from the web UI, CLI or MCP. New artifacts are private.
- Search titles, slugs and text, organize folders and retrieve previous revisions.
- Share revocable links with optional guest comments. A link follows replacements, so check new content before replacing a shared file.
- Preview HTML in a sandbox, escape raw HTML in Markdown and download PDFs. A separate content hostname enables interactive HTML and text annotations.

**Out of scope** is multi-user account management, arbitrary server-side code execution, remote URL imports, multi-file websites and package registries.

## How Bibliotheca compares

Choose Bibliotheca if one person owns the library and guests only need a review link. The standalone executable bundles the UI, runtime and SQLite. Back up one directory to keep files, revisions and conversations together.

| Feature                                | [Bibliotheca][bibliotheca-snapshot]      | [Artifact Server][artifact-server-snapshot]              | [Open Artifacts][open-artifacts-snapshot]            |
| -------------------------------------- | ---------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------- |
| Access model                           | One owner and guests                     | Local owner or private team                              | Organizations, teams and roles                       |
| Getting started                        | **Single executable** or Compose         | Portable Node.js package or Compose                      | Interactive runner or Compose                        |
| Storage                                | SQLite and local files                   | SQLite and local files, or PostgreSQL and object storage | PostgreSQL and S3-compatible storage for attachments |
| Agent publishing                       | CLI and MCP                              | CLI and MCP                                              | CLI and MCP                                          |
| Artifact packaging                     | Single, self-contained files             | Files or directories                                     | Documents with managed attachments                   |
| Sharing and review                     | Revocable links, optional guest comments | [Version-specific reviews and annotations][review-mode]  | Team, public, password-protected and expiring links  |
| Version history                        | Retrieve earlier revisions               | Compare versions                                         | Compare and restore snapshots                        |
| License                                | Apache-2.0                               | Apache-2.0 or MIT                                        | MIT                                                  |
| Lines of code                          | **10,359**                               | 163,048                                                  | 30,453                                               |
| Non-merge commits, Nov 24–Dec 23, 2026 | 7                                        | 110                                                      | 1                                                    |

[bibliotheca-snapshot]: https://github.com/iosifache/bibliotheca/tree/c095b580f75f2c1156a930bf2d7d321617993189
[artifact-server-snapshot]: https://github.com/plannotator/artifact-server/tree/f26dadd034c9d21391dd2f46f764d3e6087f82ea
[open-artifacts-snapshot]: https://github.com/emaxe/open-artifacts/tree/f1b9280913ac6cdf9782e54159506031e36f459c
[review-mode]: https://github.com/plannotator/artifact-server/blob/f26dadd034c9d21391dd2f46f764d3e6087f82ea/docs/review-mode.md

At the linked snapshots, Artifact Server had **15.7×** and Open Artifacts **2.9×** as many lines as Bibliotheca. The counts include tests, examples and deployment code across each repository, so they reflect differences in scope. All seven Bibliotheca commits landed on the import day. This 30-day window is too short to compare long-term maintenance.

<details>
<summary>Reproduce the comparison</summary>

Run these commands at each linked commit with [cloc 2.06](https://github.com/AlDanial/cloc/releases/tag/v2.06). Use the code column in the total row. Blank lines and comments are excluded.

```sh
cloc --vcs=git --include-ext=ts,tsx,js,jsx,mjs,cjs,css,sql,html --timeout 0
git rev-list --count --no-merges --since-as-filter=2026-11-24T00:00:00Z --until=2026-12-23T23:59:59Z HEAD
```

</details>

## Setup

Set a unique `ADMIN_PASSWORD` for the first start. After signing in, use **Access settings** to change it and create tokens. Remove the bootstrap password from the environment after setup. Changing it there later has no effect.

Check `curl -fsS http://localhost:3000/healthz` after starting either installation. Interactive HTML on the live server requires a [separate content hostname](#http-tls-and-reverse-proxies).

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
bibliotheca publish examples/flight-16.md --title "Two catches, one flight" --slug flight-16
bibliotheca list --search flight-16
bibliotheca get ID --revision 1 --output original.md
```

Run these commands from the checkout with the binary on your path. Substitute the returned artifact ID for `ID`. To publish a correction, edit your copy and run `bibliotheca replace ID original.md`. **Anyone with an active link will see the replacement.** Use `--help` for options.

For MCP, copy the JSON from Access settings or configure a Streamable HTTP client with the following settings. Substitute the token using your client's secret store.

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

Run `npm run test:demo` for offline desktop and mobile checks. To regenerate the video, animated preview and social image, install FFmpeg with H.264 and animated WebP encoders and run `npm run demo:record`. This uses Chrome and a temporary local server on port 3297. The manual Static demo workflow can publish to GitHub Pages only from public `main` with deployment selected.

The executable is in `dist/`. Send focused pull requests with regression tests. Report security concerns privately as described in [SECURITY.md](SECURITY.md).

After checks pass, pushes to main build downloadable archives and the GHCR `latest` image. A `vX.Y.Z` tag matching the package version on main publishes the versioned image and a GitHub release with archives and SHA-256 checksums.

[Apache License 2.0](LICENSE)
