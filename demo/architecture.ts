// Captured with "bibliotheca source" in clean checkouts on either side of PR #6.
// Keep the historical snapshots stable even when a demo build has no Git history.
export const architecture = {
  title: "Bibliotheca architecture",
  slug: "architecture",
  repository: "https://github.com/iosifache/bibliotheca",
  versions: [
    {
      source: {
        commit: "ebf4504b9de8c7369b57f4ac35db8aad44bf0e08",
        dirty: false,
      },
      createdAt: "2027-01-01T15:10:00Z",
      result: "400 · Preview blocked",
      summary: "A missing header stops the request",
      explanation:
        "On a LAN over plain HTTP, Chrome omits Sec-Fetch-Dest. The server expects iframe, so even a legitimate owner preview stops before the server can check its grant.",
      guest:
        "The guest frame requests /content. Without the iframe header, the server sends it back to the share page instead of displaying the file.",
    },
    {
      source: {
        commit: "74019229c17107574c0404f23ec20f1c42376f00",
        dirty: false,
      },
      createdAt: "2027-01-01T15:50:00Z",
      result: "200 · Preview rendered",
      summary: "A one-time grant lets the preview load",
      explanation:
        "On a LAN over plain HTTP, Chrome omits Sec-Fetch-Dest. The server accepts a form sent from an opaque origin and checks the owner’s one-time grant before returning the file.",
      guest:
        "The guest frame now receives a form POST. The server checks the session and an artifact-specific CSRF token. Revoking the link also revokes preview access.",
    },
  ],
};

export function architectureReport(
  version: (typeof architecture.versions)[number],
) {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bibliotheca architecture</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f6f8fa;color:#142b40;font:16px/1.55 system-ui,sans-serif}
main{max-width:930px;margin:auto;padding:clamp(18px,4vw,44px)}
header,ol{display:flex;align-items:center;gap:12px}
header{justify-content:space-between;flex-wrap:wrap;color:#12675f;font:600 13px monospace}
h1{font-size:clamp(28px,4vw,40px);letter-spacing:-.04em;line-height:1.1;margin:18px 0 10px}
h2{font-size:21px;line-height:1.25;margin:0 0 8px}
p{margin:0;color:#40546a}
ol{padding:0;list-style:none;margin:26px 0}
li{flex:1;position:relative;padding:16px;border:1px solid #c8d6df;border-radius:12px;background:white}
li+li{margin-left:14px}
li+li:before{content:"→";position:absolute;left:-24px;top:37%;color:#54738a}
small{display:block;font:600 12px monospace;letter-spacing:.06em;color:#467185;margin-bottom:6px}
li:last-child{background:#172f46;color:white;border-color:#172f46}
li:last-child small{color:#a3e9db}
section{border-left:4px solid #178579;padding:18px 22px;background:#e3f3ef;margin-bottom:20px}
details{border-top:1px solid #c8d6df;padding:12px 0}
summary{font-weight:600;cursor:pointer}
details p{padding:8px 0 0}
@media(max-width:720px){ol{flex-direction:column;align-items:stretch;gap:22px}li+li{margin:0}li+li:before{content:"↓";left:50%;top:-25px}li{padding:10px 14px}}
</style></head><body><main>
<header><span>BIBLIOTHECA / ARCHITECTURE</span><span>Git · ${version.source.commit.slice(0, 12)}</span></header>
<h1>How a preview reaches the browser</h1>
<p>Follow an owner opening an HTML report over plain HTTP on a local network.</p>
<ol>
<li><small>01 / LIBRARY</small><strong>Issue a preview grant</strong></li>
<li><small>02 / SHARE PAGE</small><strong>Submit a frame request</strong></li>
<li><small>03 / CONTENT SERVER</small><strong>${version.result}</strong></li>
</ol>
<section><h2>${version.summary}</h2><p>${version.explanation}</p></section>
<details><summary>What happens on a guest link?</summary><p>${version.guest}</p></details>
<details><summary>Where does the file live?</summary><p>SQLite holds the artifact’s metadata, sessions and revision history. The server reads the file bytes from the same data directory. Replacing a file keeps the artifact ID and share link intact.</p></details>
<details><summary>What keeps the preview isolated?</summary><p>The share page embeds the file in a sandboxed iframe. A second sandbox in the response policy limits the file even if it contains scripts. Interactive HTML requires a separate content hostname.</p></details>
</main></body></html>`;
}
