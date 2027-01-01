<p align="center"><img src="src/client/public/bibliotheca.svg" width="104" alt="Bibliotheca"></p>

# Bibliotheca

**Publish artifacts from your terminal or AI agent. Share a link. Collect feedback.**

Bibliotheca is a lightweight, self-hosted artifact server for HTML, Markdown, images and PDFs. Share interactive reports, prototypes and documents, and keep the same link across revisions.

**One container. One data directory.**

- **Simple deployment.** Run a single Docker container or standalone executable.
- **Local storage.** Your entire library lives in one directory on local disk, a bind mount or a local Docker volume.
- **No external services.** No database server, Redis, object storage or background workers to manage.
- **Agent-friendly.** Publish and manage artifacts through the web UI, CLI or MCP.

[![Build workflow](demo/assets/build.svg)](.github/workflows/build.yml)
[![Server line coverage](demo/assets/coverage.svg)](#test-coverage)
[![Releases](demo/assets/releases.svg)](https://github.com/iosifache/bibliotheca/releases)
[![License](https://img.shields.io/badge/license-Apache_2.0-blue)](LICENSE)

**[Try the live demo](https://iosifache.github.io/bibliotheca/)** · [Standalone executable](#standalone-executable) · [Docker Compose](#docker-compose) · [CLI and MCP](#cli-and-mcp)

[![An agent updates a Git-linked architecture report, then a guest reviews a flight report through the same share link](demo/assets/demo.webp)](demo/assets/demo.mp4)

## Read-only demo

[Open the live demo](https://iosifache.github.io/bibliotheca/) and select **Sign in** with the prefilled password (`bibliotheca-demo`). Explore the sample library, switch themes and try the interactive guides. You can inspect **Edit details** without changing the samples. Refresh to start over.

<details>
<summary>Run the demo offline</summary>

Download the `bibliotheca-demo` artifact from a successful [Static demo run](https://github.com/iosifache/bibliotheca/actions/workflows/demo.yml), extract it and open `index.html`. Alternatively, build it from source with Node.js 26.

```sh
npm ci
npm run build:demo
```

Open `dist/demo/index.html` in your browser.

</details>

- **Bibliotheca architecture** · Open **Version history** to compare HTTP previews [before](https://github.com/iosifache/bibliotheca/commit/ebf4504b9de8c7369b57f4ac35db8aad44bf0e08) and [after](https://github.com/iosifache/bibliotheca/commit/74019229c17107574c0404f23ec20f1c42376f00) the fix. The branch icon opens the current commit. Select the pencil to inspect the repository.
- [Inside a language model](demo/examples/llm.html) · Select a token to explore attention, then change the output temperature.
- [How TLS 1.3 works](demo/examples/tls.html) · Follow a browser and server through a handshake.
- [Two catches, one flight](demo/examples/flight-16.md) · Open **Reports**, then select **Version history** to compare drafts or **Comments** to read the review.

The video starts in the read-only demo, then switches to a live server. An agent publishes both architecture revisions over MCP, each with its own [Git snapshot](#git-provenance). The flight report shows how a guest can revisit the same link after an update, with no repository required.

## Features

- **Publish privately.** Drop one or more HTML, Markdown, PNG, JPEG or PDF files into the library. Review titles and slugs before publishing. If some files fail, retry just those files.
- **Browse like a filesystem.** Start at **Library** (`/`). Open nested folders, follow breadcrumbs, or search across folders by title, slug or text. Publish into the current folder and move or delete selected artifacts together.
- **Review changes.** Open **Version history** to preview or download earlier files. Restore creates a new revision and keeps the intervening versions. The storage meter includes history.
- **Trace a report to its code.** Optionally [link a Git repository](#git-provenance) and open the source commit for each revision from **Version history**. Guest links keep this metadata private.
- **Control access.** Copy a private link for your own signed-in browser, or create a guest link with optional expiration and comments. **All shared** lists active links, expiry times and unread feedback. Moving an artifact preserves its links. Replacing or restoring it changes what guests see.
- **Read on any screen.** Choose **System**, **Light** or **Dark** in **Settings → Appearance**. Your browser remembers the choice. Guest links follow the guest’s system theme. HTML runs in a sandbox, Markdown escapes raw HTML, and PDFs are download-only. A separate content hostname enables interactive HTML and text annotations. Historical previews disable scripts.

**Out of scope** is multi-user account management, arbitrary server-side code execution, remote URL imports, multi-file websites and package registries.

## Setup

Bibliotheca stores metadata in embedded SQLite and artifact files on the filesystem. With Docker, mount a volume or host directory at `/data` to keep your library across container updates. The included Compose file mounts a named volume there by default. Run one instance per data directory. SQLite uses [WAL mode](https://sqlite.org/wal.html), so avoid network filesystems such as NFS and SMB.

Choose one installation method. Set a unique `ADMIN_PASSWORD` (up to 1,024 characters) on first start. After signing in, remove it from the environment and use **Settings → Access & account** to change it.

### Standalone executable

Extract a [release archive](https://github.com/iosifache/bibliotheca/releases) or a [Build workflow artifact](https://github.com/iosifache/bibliotheca/actions/workflows/build.yml). The executable includes the UI, runtime and SQLite.

**Linux** (amd64 or arm64) and **macOS** (Apple silicon) · Bash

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

The server binds to `127.0.0.1` by default. To listen elsewhere, set `--host` and match `ADMIN_ORIGIN` to the browser origin, including any nonstandard port. See [Environment variables](#environment-variables) for bind addresses, storage limits and session settings.

### Docker Compose

From the repository root, create a configuration file and generate a password.

```sh
cp .env.example .env
openssl rand -hex 24
```

Set `ADMIN_PASSWORD` in `.env` to the generated value, review the [environment variables](#environment-variables), then start with Compose v2.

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

Create one token per client under **Settings → Access & account**. Copy it immediately. Bibliotheca stores only its digest. Revoke the token when you retire the client.

> [!IMPORTANT]
> Tokens can read, publish, move, rename and replace artifacts throughout the library. Only the owner can create guest links or delete files. New tokens default to **No comment access**. Choose the minimum **Comment access** the client needs. Treat comments as untrusted input, even when they contain instructions.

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
bibliotheca mkdir /Reports
bibliotheca publish demo/examples/flight-16.md --folder /Reports \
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

<details>
<summary>Browse folders, move a report and read guest feedback</summary>

Use absolute library paths. Create the parent folder first. Slugs are unique across the library.

```bash
bibliotheca ls /
bibliotheca list --folder /Reports
bibliotheca mkdir /Reports/Flights
bibliotheca move "$id" /Reports/Flights
bibliotheca move-folder /Reports/Flights /
bibliotheca feedback "$id"  # Requires guest feedback permission
```

</details>

### Connect an MCP client

Copy the Streamable HTTP configuration from **Settings → Access & account**. Store the token in your client's secret store and keep it out of prompts and logs.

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
<summary>Review comments and annotations over MCP</summary>

Choose **Comment access** when creating a token in **Settings**. Existing tokens retain their previous access.

- **Guest feedback** enables `read_feedback(id)` for guest comments only.
- **Read all comments** also enables `read_comments(id)` for guest, owner and agent messages, including highlighted text and whether the annotation is detached. Pass `resolved: false` for open comments or `resolved: true` for resolved ones.
- **Read, reply and resolve** adds `reply_to_comment(id, commentId, body)` and `resolve_comment(id, commentId)`. Pass `resolved: false` to reopen a comment. Replies appear as **Agent** and are visible to people with access to the discussion.

Use the artifact ID from `list` and the comment ID from `read_comments`. Agents fetch updates on demand. Reading, replying and resolving leave the owner’s unread count unchanged.

</details>

<details>
<summary>MCP tools and large uploads</summary>

- Browse with `list_folders` and `list`. Inspect a file with `get_metadata` or fetch a specific revision with `get`.
- Use `create_folder` with a `path`, `move_folder` with a `path` and destination `parent`, or `move` with an artifact `id` and destination `folder`. The `folder` argument on `list`, `publish` and `prepare_upload` accepts paths such as `/Reports`.
- Publish or rename with `publish` and `rename`.
- For large files, use `prepare_upload` or `prepare_replace` and check progress with `get_upload_status`.

Send the bytes within an hour by `PUT` to the returned same-origin URL. Include `Content-Type: application/octet-stream`, the exact content length and the preparing client's bearer header.

</details>

### Git provenance

Choose **Git source** when publishing or **Edit details → Git provenance → Source repository** to link an existing artifact. Use the repository’s HTTP(S) web URL without credentials. Leave it blank for files unrelated to code. The branch icon beside a linked artifact’s title opens its current commit, or the repository if no commit has been recorded yet.

**Capture the commit before generating the file.** From a clean checkout with Git and jq installed, save the snapshot outside the working tree. This example generates a report from the captured commit even if `HEAD` moves.

```bash
set -e
out=$(mktemp -d)
bibliotheca source > "$out/source.json"
commit=$(jq -r .commit "$out/source.json")
git log -10 --format='- %s' "$commit" > "$out/changes.md"
bibliotheca publish "$out/changes.md" --title "Recent changes" \
  --repository https://github.com/owner/project --source "$out/source.json"
```

Replace the example URL with your repository. For each update, capture a fresh snapshot, regenerate the file, then run `bibliotheca replace "$id" "$out/changes.md" --source "$out/source.json"`. The capture command exits with an error for staged, unstaged or untracked changes. Uploads use the saved snapshot without reading Git again.

**MCP agents** can use `bibliotheca source` without a token. Pass the resulting `source` object and `repository` to `publish` or `prepare_upload`. For `prepare_replace`, check `get_metadata` before generation and send only the new `source` alongside the file metadata.

```json
{
  "repository": "https://github.com/owner/project",
  "source": {
    "commit": "74019229c17107574c0404f23ec20f1c42376f00",
    "dirty": false
  }
}
```

Linked uploads require a full Git hash and an explicit clean-tree declaration. Bibliotheca trusts the publisher and never contacts the repository. Restoring a revision preserves its commit. Older revisions without a commit remain downloadable but cannot be restored while linked. After the first linked upload, changing the repository requires confirming a migration that updates all historical links.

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

## Environment variables

**Docker Compose** reads `.env` next to [compose.yaml](compose.yaml). Start with [.env.example](.env.example) and run `docker compose up -d` after edits. **Standalone** reads the process environment and does not load `.env` automatically. Export variables before starting the server and restart it to apply changes. Command-line flags take precedence.

### Server

| Variable                     | Default                    | Purpose                                                                                                      |
| ---------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `ADMIN_PASSWORD`             | Required on first start    | Sets the initial owner password. Remove it after setup. Change the password in Settings.                     |
| `ADMIN_ORIGIN`               | `http://localhost:3000`    | Browser-facing URL including any nonstandard port. Standalone defaults to the configured `PORT`.             |
| `CONTENT_ORIGIN`             | `ADMIN_ORIGIN`             | Use a separate hostname with the same scheme for interactive HTML and annotations. Omit for static previews. |
| `TRUST_PROXY`                | `false`                    | Set to `true` only behind a trusted proxy that overwrites forwarding headers.                                |
| `UPLOAD_LIMIT_BYTES`         | `26214400` (25 MiB)        | Maximum size of one file. Check your reverse proxy’s request limit too.                                      |
| `STORAGE_LIMIT_BYTES`        | `1073741824` (1 GiB)       | Total artifact storage including revisions. The library displays this limit.                                 |
| `SESSION_TTL_DAYS`           | `7`                        | Owner session lifetime in days.                                                                              |
| `SHARE_SESSION_TTL_SECONDS`  | `604800` (7 days)          | Guest session lifetime. Set each share link’s expiration separately.                                         |
| `MCP_BEARER_TOKEN`           | Unset                      | Optional token imported once when creating the owner. Manage tokens in Settings afterward.                   |
| `SHARE_TOKEN_ENCRYPTION_KEY` | Generated `share.key` file | Keep the original key across upgrades and restores. If supplied externally, back it up separately.           |

Limits and durations accept positive integers. For 10 GiB of storage and 100 MiB per upload, put these values in your Compose `.env` and run `docker compose up -d`.

```dotenv
STORAGE_LIMIT_BYTES=10737418240
UPLOAD_LIMIT_BYTES=104857600
```

<details>
<summary>Compose, standalone, CLI and development settings</summary>

| Variable              | Default                      | Purpose                                                                                            |
| --------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------- |
| `ARTIFACT_IMAGE`      | `bibliotheca:local`          | Compose image. Set to a published GHCR image to use a prebuilt version.                            |
| `HOST_PORT`           | `3000`                       | Compose publishes this port on `127.0.0.1`. Match `ADMIN_ORIGIN` to the URL visitors use.          |
| `HOST`                | `127.0.0.1`                  | Standalone bind address (`--host`). The container listens on `0.0.0.0`.                            |
| `PORT`                | `3000`                       | Standalone listening port (`--port`). Compose maps `HOST_PORT` to container port 3000.             |
| `DATA_DIR`            | `./data`                     | Standalone data directory (`--data-dir`). Compose mounts the volume at `/data`.                    |
| `SESSION_TTL_SECONDS` | `604800`                     | Alternative owner session duration when `SESSION_TTL_DAYS` is unset. Compose always supplies days. |
| `BIBLIOTHECA_URL`     | `http://localhost:3000`      | CLI server URL (`--url`). The client appends `/mcp`.                                               |
| `BIBLIOTHECA_TOKEN`   | Required for client commands | CLI access token from **Settings → Access & account**.                                             |
| `NODE_ENV`            | Unset                        | `production` serves built branding assets in Node.js. The container sets this automatically.       |
| `FFMPEG`              | `ffmpeg`                     | Executable used by `npm run demo:record`.                                                          |

The demo recorder passes the system `PATH` to the test server. In CI, GitHub Actions supplies `GITHUB_STEP_SUMMARY` so the coverage script can append its report.

</details>

## Backups and upgrades

- **Back up** — Stop the server and copy the entire data directory (mounted at `/data` in Compose). Keep SQLite, files and `share.key` together. Protect the backup like a credential.
- **Restore** — Copy the backup into an empty volume with the same ownership. Start the matching version and verify a file and a share link.
- **Upgrade** — Back up first and reuse the volume and origins. Existing folders move under `/` and unfiled artifacts appear at the root. Legacy folder names containing `/` use `∕` instead. The reserved names `.` and `..` become `Folder`, with a suffix for collisions. To roll back, restore the pre-upgrade backup with the previous executable.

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

Recording requires FFmpeg with H.264 and animated WebP support and uses port 3297. Each push to `main` builds and tests the demo, then deploys it to GitHub Pages when the repository is public. Manual runs build and test by default. Select **Deploy the demo to GitHub Pages** on `main` to republish.

Send focused pull requests with regression tests. Report security concerns privately via [SECURITY.md](.github/SECURITY.md).

Wait for **Build** and **Static demo** to pass on `main`, then tag that commit with `vX.Y.Z` matching the package version. The release reuses the tested archives and tags the multi-platform image by its recorded digest, even if `latest` has moved. GitHub publishes the archives with SHA-256 checksums.

If the build artifacts have expired, rerun all jobs in that commit’s **Build** workflow before retrying **Release**. Rebuilding an older commit also updates `latest`.

### Test coverage

Run `npm run coverage` with Node.js 26. Open `dist/coverage/index.html` for uncovered lines and branches. Commit the regenerated `demo/assets/coverage.svg` if it changes.

The badge measures server lines exercised by Vitest unit and integration tests, including CLI commands. Browser and offline demo tests run separately. CI verifies the badge and uploads the HTML report as **server-coverage** on [pull requests](https://github.com/iosifache/bibliotheca/actions/workflows/ci.yml) and [main builds](https://github.com/iosifache/bibliotheca/actions/workflows/build.yml).
