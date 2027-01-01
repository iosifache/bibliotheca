import { currentTheme } from "@/lib/theme";
import { useState, useEffect } from "react";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";

interface Revision {
  source?: { commit: string; dirty: false } | null;
  revision: number;
  filename: string;
  fileType: string;
  createdAt: string;
  sizeBytes: number;
}
function commitUrl(repository: string, commit: string) {
  const gitlab = new URL(repository).hostname.split(".").includes("gitlab");
  return repository + (gitlab ? "/-/commit/" : "/commit/") + commit;
}

export function Revisions({
  repository,
  download,
  id,
  title,
  api,
  close,
  refresh,
}: {
  repository?: string | null;
  download?: (id: string, revision: number) => string;
  id: string;
  title: string;
  api: (path: string, options?: RequestInit) => Promise<unknown>;
  close: () => void;
  refresh: () => Promise<void>;
}) {
  const path = "/api/artifacts/" + id + "/revisions";
  const [items, setItems] = useState<Revision[]>([]);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api(path)
      .then((data) =>
        setItems((data as Revision[]).sort((a, b) => b.revision - a.revision)),
      )
      .catch((e) => setError(e.message));
  }, [api, path]);
  async function action(version: number, restore: boolean) {
    if (
      restore &&
      !window.confirm(
        "Restore v" +
          version +
          " as a new revision? Anyone with an active link will see it.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const url = path + "/" + version;
      if (restore) {
        await api(url + "/restore", { method: "POST" });
        await refresh();
        close();
      } else {
        const { html } = (await api(
          url + "?preview=1&theme=" + currentTheme(),
        )) as { html: string };
        setPreview(
          `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">` +
            html,
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto">
        <DialogTitle>Version history</DialogTitle>
        <DialogDescription>
          {title} · Previews are static. Download PDFs to view them.
        </DialogDescription>
        {error && <p role="alert">{error}</p>}
        {preview && (
          <iframe
            title="Revision preview"
            className="w-full h-72 bg-white border"
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={preview}
          />
        )}
        {items.map((v, i) => (
          <div
            key={v.revision}
            className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm"
          >
            <div className="min-w-0 flex-auto">
              <strong>
                v{v.revision}
                {i === 0 ? " · Current" : ""}
              </strong>{" "}
              <span className="break-all">{v.filename}</span>
              <p className="text-muted-foreground">
                {new Date(v.createdAt).toLocaleString()} ·{" "}
                {v.sizeBytes.toLocaleString()} bytes
              </p>
              {repository &&
                (v.source ? (
                  <p className="text-xs">
                    <a
                      className="underline font-mono"
                      href={commitUrl(repository, v.source.commit)}
                      target="_blank"
                      rel="noreferrer"
                      title={v.source.commit}
                    >
                      {v.source.commit.slice(0, 12)}
                    </a>{" "}
                    · Clean tree reported
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No recorded commit
                  </p>
                ))}
            </div>
            {v.fileType !== "pdf" && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void action(v.revision, false)}
              >
                Preview
              </Button>
            )}
            <a
              className="underline"
              href={
                download ? download(id, v.revision) : path + "/" + v.revision
              }
              download={v.filename}
            >
              Download
            </a>
            {i !== 0 && (
              <Button
                size="sm"
                disabled={busy || !!download || (!!repository && !v.source)}
                title={
                  repository && !v.source
                    ? "Restoring a linked artifact requires a recorded commit"
                    : undefined
                }
                onClick={() => void action(v.revision, true)}
              >
                Restore
              </Button>
            )}
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}
