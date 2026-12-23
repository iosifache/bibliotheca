import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useLayoutEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Copy,
  Eye,
  FilePlus2,
  Folder,
  FolderCog,
  Link2,
  LogOut,
  MessageSquare,
  Pencil,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface Artifact {
  id: string;
  title: string;
  slug: string;
  fileType: "html" | "markdown" | "png" | "jpeg" | "pdf";
  mediaType: string;
  originalName: string;
  sizeBytes: number;
  folderId: string | null;
  folderName: string | null;
  createdAt: string;
  updatedAt: string;
  shared: boolean;
  commentsEnabled: boolean;
}
interface FolderRecord {
  id: string;
  name: string;
  artifactCount: number;
  createdAt: string;
  updatedAt: string;
}
interface CommentRecord {
  id: string;
  authorType: "owner" | "guest";
  displayName: string;
  body: string;
  annotation: {
    quote: string;
    prefix: string;
    suffix: string;
    artifactVersion: string;
    detached: boolean;
  } | null;
  createdAt: string;
}
interface ShareDetails {
  url: string;
  commentsEnabled: boolean;
  createdAt: string;
}
interface ArtifactDetails {
  artifact: Artifact;
  share: ShareDetails | null;
  comments: CommentRecord[];
}
interface McpConfiguration {
  bearerToken: string;
}
interface Confirmation {
  title: string;
  description: string;
  actionLabel: string;
  destructive?: boolean;
  run: () => Promise<void>;
}

type SortKey = "title" | "size" | "visibility" | "folder" | "updated";
type SortDirection = "ascending" | "descending";

function SortableHeader({
  label,
  sortKey,
  activeKey,
  direction,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  activeKey: SortKey;
  direction: SortDirection;
  onSort: (key: SortKey) => void;
}) {
  const active = sortKey === activeKey;
  const Icon = !active
    ? ArrowUpDown
    : direction === "ascending"
      ? ArrowUp
      : ArrowDown;
  return (
    <th aria-sort={active ? direction : "none"}>
      <button type="button" onClick={() => onSort(sortKey)}>
        {label}
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </th>
  );
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Use the selection-based fallback when clipboard permissions are denied.
    }
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  if (!copied) throw new Error("Clipboard access is unavailable");
}

async function parseResponse<T>(response: Response): Promise<T> {
  const data =
    response.status === 204
      ? undefined
      : await response.json().catch(() => undefined);
  if (!response.ok) {
    const message =
      data?.error?.message ?? `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data as T;
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function Login({
  onAuthenticated,
}: {
  onAuthenticated: (csrfToken: string) => void;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await parseResponse<{ csrfToken: string }>(
        await fetch("/api/login", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        }),
      );
      onAuthenticated(data.csrfToken);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Sign-in failed",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <Card className="w-full max-w-md border-slate-300/80 bg-white/90 shadow-2xl backdrop-blur">
        <CardHeader className="space-y-4 text-center">
          <img src="/bibliotheca.svg" alt="" className="mx-auto size-16" />
          <div>
            <CardTitle className="text-2xl">Bibliotheca</CardTitle>
            <CardDescription className="mt-2">
              Sign in to manage private files and sharing.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-4">
            <label className="field-label">
              Admin password
              <Input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                autoFocus
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function UploadDialog({
  open,
  onOpenChange,
  folders,
  api,
  onDone,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  folders: FolderRecord[];
  api: (path: string, options?: RequestInit) => Promise<unknown>;
  onDone: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const formElement = event.currentTarget;
    const formData = new FormData(formElement);
    try {
      await api("/api/artifacts", { method: "POST", body: formData });
      formElement.reset();
      onOpenChange(false);
      await onDone();
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Upload failed",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Publish artifact"
      description="One self-contained HTML, Markdown, PNG, JPEG, or PDF file."
    >
      <form onSubmit={submit} className="grid gap-4">
        <label className="field-label">
          Title
          <Input name="title" maxLength={200} required />
        </label>
        <label className="field-label">
          Slug
          <Input
            name="slug"
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            maxLength={100}
            placeholder="quarterly-report"
            required
          />
        </label>
        <label className="field-label">
          Folder
          <Select name="folderId" defaultValue="">
            <option value="">Unfiled</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="field-label">
          File
          <Input
            name="file"
            type="file"
            accept=".html,.htm,.md,.markdown,.png,.jpg,.jpeg,.pdf"
            required
          />
        </label>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button disabled={busy}>
            <Upload className="h-4 w-4" />
            {busy ? "Publishing…" : "Publish privately"}
          </Button>
        </DialogFooter>
      </form>
    </FormDialog>
  );
}

function ReplaceDialog({
  artifact,
  onOpenChange,
  api,
  onDone,
}: {
  artifact: Artifact | null;
  onOpenChange: (value: boolean) => void;
  api: (path: string, options?: RequestInit) => Promise<unknown>;
  onDone: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!artifact) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/artifacts/${artifact.id}/replace`, {
        method: "POST",
        body: new FormData(event.currentTarget),
      });
      onOpenChange(false);
      await onDone();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Replacement failed",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormDialog
      open={Boolean(artifact)}
      onOpenChange={onOpenChange}
      title={`Replace ${artifact?.title ?? "artifact"}`}
      description="The URL and comments remain unchanged. A failed replacement leaves the current file intact."
    >
      <form onSubmit={submit} className="grid gap-4">
        <label className="field-label">
          New file
          <Input
            name="file"
            type="file"
            accept=".html,.htm,.md,.markdown,.png,.jpg,.jpeg,.pdf"
            required
          />
        </label>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button disabled={busy}>
            {busy ? "Replacing…" : "Replace file"}
          </Button>
        </DialogFooter>
      </form>
    </FormDialog>
  );
}

function RenameDialog({
  artifact,
  onOpenChange,
  api,
  onDone,
}: {
  artifact: Artifact | null;
  onOpenChange: (value: boolean) => void;
  api: (path: string, options?: RequestInit) => Promise<unknown>;
  onDone: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!artifact) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api(`/api/artifacts/${artifact.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: data.get("title"),
          slug: data.get("slug"),
        }),
      });
      onOpenChange(false);
      await onDone();
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Rename failed",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormDialog
      open={Boolean(artifact)}
      onOpenChange={onOpenChange}
      title={`Rename ${artifact?.title ?? "artifact"}`}
      description="Changing the slug changes the artifact URL. Existing content and revisions remain unchanged."
    >
      <form onSubmit={submit} className="grid gap-4">
        <label className="field-label">
          Title
          <Input
            name="title"
            maxLength={200}
            defaultValue={artifact?.title}
            required
          />
        </label>
        <label className="field-label">
          Slug
          <Input
            name="slug"
            maxLength={100}
            defaultValue={artifact?.slug}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            required
          />
        </label>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button>
        </DialogFooter>
      </form>
    </FormDialog>
  );
}

function PreviewDialog({
  artifact,
  url,
  onOpenChange,
}: {
  artifact: Artifact | null;
  url: string | null;
  onOpenChange: (value: boolean) => void;
}) {
  return (
    <Dialog open={Boolean(artifact && url)} onOpenChange={onOpenChange}>
      <DialogContent className="h-screen w-screen max-w-none gap-0 rounded-none border-0 p-0 shadow-none [&>button]:right-3 [&>button]:top-2 [&>button]:z-10 [&>button]:grid [&>button]:h-8 [&>button]:w-8 [&>button]:place-items-center [&>button]:bg-neutral-200 [&>button]:text-neutral-800 [&>button]:opacity-100 [&>button]:hover:bg-neutral-300">
        <DialogTitle className="sr-only">Preview {artifact?.title}</DialogTitle>
        <DialogDescription className="sr-only">
          Content runs on the isolated content origin. HTML scripts receive no
          admin credentials or share token.
        </DialogDescription>
        {url && (
          <iframe
            title={`Preview ${artifact?.title}`}
            className="h-full w-full border-0 bg-white"
            src={`${url}&admin=1`}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ShareDialog({
  artifact,
  details,
  open,
  onOpenChange,
  api,
  refreshDetails,
  confirm,
}: {
  artifact: Artifact | null;
  details: ArtifactDetails | null;
  open: boolean;
  onOpenChange: (value: boolean) => void;
  api: (path: string, options?: RequestInit) => Promise<unknown>;
  refreshDetails: () => Promise<void>;
  confirm: (value: Confirmation) => void;
}) {
  const [commentsEnabled, setCommentsEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(
    () => setCommentsEnabled(details?.share?.commentsEnabled ?? false),
    [details],
  );
  if (!artifact) return null;
  async function save() {
    setBusy(true);
    setError("");
    try {
      await api(`/api/artifacts/${artifact!.id}/share`, {
        method: details?.share ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentsEnabled }),
      });
      await refreshDetails();
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Sharing failed",
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    if (!details?.share) return;
    setError("");
    try {
      await copyText(details.share.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch (copyError) {
      setError(
        copyError instanceof Error ? copyError.message : "Could not copy link",
      );
    }
  }
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Share artifact"
      description="The full link contains a random revocable token. The bare slug does not grant access."
    >
      <div className="grid gap-4">
        {details?.share ? (
          <>
            <label className="field-label">
              Share link
              <div className="flex gap-2">
                <Input readOnly value={details.share.url} />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => void copy()}
                  aria-label="Copy share link"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              <span className="text-xs text-muted-foreground">
                {copied ? "Copied" : "Treat this link as a secret."}
              </span>
            </label>
          </>
        ) : (
          <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            This artifact is private.
          </div>
        )}
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={commentsEnabled}
            onChange={(event) => setCommentsEnabled(event.target.checked)}
            className="h-4 w-4"
          />
          Allow unverified guests with the link to comment
        </label>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          {details?.share && (
            <Button
              variant="destructive"
              onClick={() =>
                confirm({
                  title: "Revoke sharing?",
                  description:
                    "The current link and all active guest sessions will stop working immediately.",
                  actionLabel: "Revoke link",
                  destructive: true,
                  run: async () => {
                    await api(`/api/artifacts/${artifact.id}/share`, {
                      method: "DELETE",
                    });
                    await refreshDetails();
                  },
                })
              }
            >
              Revoke
            </Button>
          )}
          <Button onClick={save} disabled={busy}>
            {details?.share ? "Save settings" : "Create share link"}
          </Button>
        </DialogFooter>
      </div>
    </FormDialog>
  );
}

function CommentsDialog({
  artifact,
  details,
  open,
  onOpenChange,
  api,
  refreshDetails,
  confirm,
}: {
  artifact: Artifact | null;
  details: ArtifactDetails | null;
  open: boolean;
  onOpenChange: (value: boolean) => void;
  api: (path: string, options?: RequestInit) => Promise<unknown>;
  refreshDetails: () => Promise<void>;
  confirm: (value: Confirmation) => void;
}) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  if (!artifact) return null;
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api(`/api/artifacts/${artifact!.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      setBody("");
      await refreshDetails();
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Comments · ${artifact.title}`}
      description="Comments are plain text and remain attached when the file is replaced."
    >
      <div className="max-h-72 space-y-3 overflow-auto pr-1">
        {details?.comments.length ? (
          details.comments.map((comment) => (
            <div key={comment.id} className="rounded-lg border bg-muted/30 p-3">
              <div className="mb-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span>
                  {comment.displayName}
                  {comment.authorType === "guest"
                    ? " · unverified guest"
                    : ""}{" "}
                  · {new Date(comment.createdAt).toLocaleString()}
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Delete comment"
                  onClick={() =>
                    confirm({
                      title: "Delete comment?",
                      description: "This comment will be permanently removed.",
                      actionLabel: "Delete",
                      destructive: true,
                      run: async () => {
                        await api(`/api/comments/${comment.id}`, {
                          method: "DELETE",
                        });
                        await refreshDetails();
                      },
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              {comment.annotation && (
                <blockquote className="mb-2 border-l-2 border-neutral-500 bg-neutral-100 px-3 py-2 text-xs text-neutral-900">
                  {comment.annotation.quote}
                  {comment.annotation.detached && (
                    <span className="mt-1 block font-mono text-[10px] font-semibold uppercase tracking-wide text-neutral-600">
                      Previous artifact version
                    </span>
                  )}
                </blockquote>
              )}
              <p className="whitespace-pre-wrap text-sm">{comment.body}</p>
            </div>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">No comments yet.</p>
        )}
      </div>
      <form onSubmit={submit} className="grid gap-3">
        <label className="field-label">
          Owner comment
          <textarea
            className="field"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={5000}
            required
          />
        </label>
        <DialogFooter>
          <Button disabled={busy}>Post as owner</Button>
        </DialogFooter>
      </form>
    </FormDialog>
  );
}

function FoldersDialog({
  open,
  onOpenChange,
  folders,
  api,
  refresh,
  confirm,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  folders: FolderRecord[];
  api: (path: string, options?: RequestInit) => Promise<unknown>;
  refresh: () => Promise<void>;
  confirm: (value: Confirmation) => void;
}) {
  const [name, setName] = useState("");
  async function create(event: FormEvent) {
    event.preventDefault();
    await api("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    setName("");
    await refresh();
  }
  async function rename(folder: FolderRecord) {
    const next = window.prompt("Folder name", folder.name);
    if (!next || next === folder.name) return;
    await api(`/api/folders/${folder.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: next }),
    });
    await refresh();
  }
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Folders"
      description="Folders are flat. Deleting one leaves its artifacts unfiled."
    >
      <form onSubmit={create} className="flex gap-2">
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="New folder name"
          maxLength={100}
          required
        />
        <Button>Create</Button>
      </form>
      <div className="grid gap-2">
        {folders.map((folder) => (
          <div
            key={folder.id}
            className="flex items-center gap-3 rounded-lg border p-3"
          >
            <Folder className="h-4 w-4 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{folder.name}</div>
              <div className="text-xs text-muted-foreground">
                {folder.artifactCount} artifact
                {folder.artifactCount === 1 ? "" : "s"}
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void rename(folder)}
            >
              Rename
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Delete folder ${folder.name}`}
              onClick={() =>
                confirm({
                  title: `Delete ${folder.name}?`,
                  description: "Artifacts in this folder will become unfiled.",
                  actionLabel: "Delete folder",
                  destructive: true,
                  run: async () => {
                    await api(`/api/folders/${folder.id}`, {
                      method: "DELETE",
                    });
                    await refresh();
                  },
                })
              }
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>
    </FormDialog>
  );
}

function McpSetupDialog({
  open,
  onOpenChange,
  api,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: (path: string, options?: RequestInit) => Promise<unknown>;
}) {
  const [configuration, setConfiguration] = useState<McpConfiguration | null>(
    null,
  );
  const [error, setError] = useState("");
  const [tokens, setTokens] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const result = (await api("/api/mcp-configuration")) as {
      tokens: typeof tokens;
    };
    setTokens(result.tokens);
  }, [api]);
  useEffect(() => {
    setConfiguration(null);
    setError("");
    if (open) void refresh().catch((e) => setError(e.message));
  }, [open, refresh]);
  async function submit(
    event: FormEvent<HTMLFormElement>,
    action: "tokens" | "password",
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      const result = await api("/api/" + action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      if (action === "password") {
        window.location.reload();
        return;
      }
      setConfiguration(result as McpConfiguration);
      form.reset();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    if (!window.confirm("Revoke this token? Its clients will lose access."))
      return;
    try {
      await api("/api/tokens/" + id, { method: "DELETE" });
      setConfiguration(null);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const url =
    typeof window === "undefined" ? "/mcp" : `${window.location.origin}/mcp`;
  const agentConfiguration = configuration
    ? JSON.stringify(
        {
          mcpServers: {
            bibliotheca: {
              type: "http",
              url,
              headers: {
                Authorization: `Bearer ${configuration.bearerToken}`,
              },
            },
          },
        },
        null,
        2,
      )
    : "";
  async function copy(value: string) {
    await copyText(value);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="min-w-0 max-h-[90dvh] overflow-y-auto overflow-x-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Access settings</DialogTitle>
          <DialogDescription>
            MCP tokens can read and update all artifacts. Create a separate
            token for each client.
          </DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="min-w-0 space-y-4">
          <details className="rounded-md border p-3 text-sm">
            <summary className="cursor-pointer font-medium">
              Change admin password
            </summary>
            <form
              className="mt-3 space-y-2"
              onSubmit={(e) => void submit(e, "password")}
            >
              <Input
                type="password"
                name="current"
                autoComplete="current-password"
                required
                placeholder="Current password"
                aria-label="Current password"
              />
              <Input
                type="password"
                name="password"
                autoComplete="new-password"
                required
                minLength={12}
                placeholder="New password (12+ characters)"
                aria-label="New password"
              />
              <Button disabled={busy}>Save and sign out everywhere</Button>
            </form>
          </details>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">MCP URL</p>
            <div className="flex min-w-0 gap-2">
              <Input
                readOnly
                value={url}
                aria-label="MCP URL"
                className="min-w-0"
              />
              <Button
                size="icon"
                variant="outline"
                onClick={() => void copy(url)}
                aria-label="Copy MCP URL"
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="space-y-2 text-sm">
            <h3 className="font-medium">Access tokens</h3>
            {tokens.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-2"
              >
                <span className="truncate">{t.name}</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void revoke(t.id)}
                >
                  Revoke
                </Button>
              </div>
            ))}
            <form
              className="flex gap-2"
              onSubmit={(e) => void submit(e, "tokens")}
            >
              <Input
                className="min-w-0"
                required
                maxLength={64}
                name="name"
                placeholder="Token name"
                aria-label="Token name"
              />
              <Button disabled={busy}>Create token</Button>
            </form>
          </div>
          {configuration && (
            <>
              <p className="text-sm">
                Copy this token now. It will only be shown once.
              </p>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Bearer credential</p>
                <div className="flex min-w-0 gap-2">
                  <Input
                    readOnly
                    value={configuration.bearerToken}
                    aria-label="MCP bearer credential"
                    className="min-w-0 font-mono text-xs"
                  />
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => void copy(configuration.bearerToken)}
                    aria-label="Copy MCP bearer credential"
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">
                    Generic agent configuration
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void copy(agentConfiguration)}
                  >
                    <Copy className="h-4 w-4" /> Copy JSON
                  </Button>
                </div>
                <pre className="max-h-72 w-full max-w-full overflow-auto whitespace-pre-wrap break-all rounded-md border bg-neutral-950 p-4 text-xs text-neutral-100">
                  <code>{agentConfiguration}</code>
                </pre>
              </div>
            </>
          )}{" "}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmDialog({
  confirmation,
  onClose,
}: {
  confirmation: Confirmation | null;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setBusy(false);
    setError("");
  }, [confirmation]);
  async function run() {
    if (!confirmation) return;
    setBusy(true);
    try {
      await confirmation.run();
      onClose();
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Action failed",
      );
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={Boolean(confirmation)}
      onOpenChange={(value) => !value && onClose()}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{confirmation?.title}</DialogTitle>
          <DialogDescription>{confirmation?.description}</DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={confirmation?.destructive ? "destructive" : "default"}
            disabled={busy}
            onClick={run}
          >
            {busy ? "Working…" : confirmation?.actionLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function App() {
  const [auth, setAuth] = useState<"loading" | "guest" | "authenticated">(
    "loading",
  );
  const [csrfToken, setCsrfToken] = useState("");
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [search, setSearch] = useState("");
  const [folderFilter, setFolderFilter] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("updated");
  const [sortDirection, setSortDirection] =
    useState<SortDirection>("descending");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [mcpSetupOpen, setMcpSetupOpen] = useState(false);
  const [replaceArtifact, setReplaceArtifact] = useState<Artifact | null>(null);
  const [renameArtifact, setRenameArtifact] = useState<Artifact | null>(null);
  const [previewArtifact, setPreviewArtifact] = useState<Artifact | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [detailArtifact, setDetailArtifact] = useState<Artifact | null>(null);
  const [details, setDetails] = useState<ArtifactDetails | null>(null);
  const [detailMode, setDetailMode] = useState<"share" | "comments" | null>(
    null,
  );
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/session", { credentials: "same-origin" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        setCsrfToken(data.csrfToken);
        setAuth("authenticated");
      })
      .catch(() => setAuth("guest"));
  }, []);

  const api = useCallback(
    async (path: string, options: RequestInit = {}) => {
      const headers = new Headers(options.headers);
      if (options.method && !["GET", "HEAD"].includes(options.method))
        headers.set("X-CSRF-Token", csrfToken);
      const response = await fetch(path, {
        ...options,
        headers,
        credentials: "same-origin",
      });
      if (response.status === 401) setAuth("guest");
      return parseResponse<unknown>(response);
    },
    [csrfToken],
  );

  // A mutation started before a search edit must refresh the current filters.
  const filters = useRef({ search, folderFilter });
  const generation = useRef(0);
  useLayoutEffect(() => {
    filters.current = { search, folderFilter };
    generation.current++;
  }, [search, folderFilter, auth]);
  const refresh = useCallback(async () => {
    if (auth !== "authenticated") return;
    const current = ++generation.current;
    const { search, folderFilter } = filters.current;
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (search.trim()) query.set("search", search.trim());
      if (folderFilter) query.set("folder", folderFilter);
      const [artifactData, folderData] = await Promise.all([
        api(`/api/artifacts?${query}`) as Promise<{ artifacts: Artifact[] }>,
        api("/api/folders") as Promise<{ folders: FolderRecord[] }>,
      ]);
      if (current !== generation.current) return;
      setArtifacts(artifactData.artifacts);
      setFolders(folderData.folders);
    } catch (error) {
      if (current === generation.current)
        setNotice(error instanceof Error ? error.message : "Refresh failed");
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [api, auth]);
  useEffect(() => {
    void refresh();
  }, [refresh, folderFilter, search]);

  const refreshDetails = useCallback(async () => {
    if (!detailArtifact) return;
    const data = (await api(
      `/api/artifacts/${detailArtifact.id}`,
    )) as ArtifactDetails;
    setDetails(data);
    setArtifacts((current) =>
      current.map((item) =>
        item.id === data.artifact.id ? data.artifact : item,
      ),
    );
  }, [api, detailArtifact]);
  useEffect(() => {
    if (detailArtifact && detailMode) void refreshDetails();
  }, [detailArtifact, detailMode, refreshDetails]);

  const openPreview = useCallback(
    async (artifact: Artifact) => {
      try {
        const grant = (await api(
          `/api/artifacts/${artifact.id}/preview-grant`,
          {
            method: "POST",
          },
        )) as { url: string };
        const url = new URL(window.location.href);
        url.searchParams.set("view", artifact.id);
        window.history.replaceState(null, "", url);
        setPreviewArtifact(artifact);
        setPreviewUrl(grant.url);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Preview failed");
      }
    },
    [api],
  );

  useEffect(() => {
    const artifactId = new URLSearchParams(window.location.search).get("view");
    if (
      !artifactId ||
      !artifacts.length ||
      previewUrl ||
      auth !== "authenticated"
    )
      return;
    const artifact = artifacts.find((item) => item.id === artifactId);
    if (artifact) {
      void openPreview(artifact);
      return;
    }
    void api(`/api/artifacts/${artifactId}`)
      .then((value) => openPreview((value as ArtifactDetails).artifact))
      .catch((error) =>
        setNotice(
          error instanceof Error ? error.message : "Artifact not found",
        ),
      );
  }, [api, artifacts, auth, openPreview, previewUrl]);
  async function moveArtifact(artifact: Artifact, folderId: string) {
    await api(`/api/artifacts/${artifact.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folderId: folderId || null }),
    });
    await refresh();
  }
  function openDetails(artifact: Artifact, mode: "share" | "comments") {
    setDetails(null);
    setDetailArtifact(artifact);
    setDetailMode(mode);
  }
  function closeDetails() {
    setDetailMode(null);
    setDetailArtifact(null);
    setDetails(null);
  }

  function changeSort(key: SortKey) {
    if (key === sortKey) {
      setSortDirection((current) =>
        current === "ascending" ? "descending" : "ascending",
      );
      return;
    }
    setSortKey(key);
    setSortDirection(key === "updated" ? "descending" : "ascending");
  }

  const sortedArtifacts = useMemo(() => {
    const direction = sortDirection === "ascending" ? 1 : -1;
    return [...artifacts].sort((left, right) => {
      let comparison = 0;
      if (sortKey === "title")
        comparison = left.title.localeCompare(right.title, undefined, {
          sensitivity: "base",
        });
      if (sortKey === "size") comparison = left.sizeBytes - right.sizeBytes;
      if (sortKey === "visibility")
        comparison = (left.shared ? "Shared" : "Private").localeCompare(
          right.shared ? "Shared" : "Private",
        );
      if (sortKey === "folder")
        comparison = (left.folderName ?? "Unfiled").localeCompare(
          right.folderName ?? "Unfiled",
          undefined,
          { sensitivity: "base" },
        );
      if (sortKey === "updated")
        comparison = left.updatedAt.localeCompare(right.updatedAt);
      if (comparison === 0)
        comparison = left.title.localeCompare(right.title, undefined, {
          sensitivity: "base",
        });
      return comparison * direction;
    });
  }, [artifacts, sortDirection, sortKey]);

  if (auth === "loading")
    return (
      <main className="grid min-h-screen place-items-center">
        <img
          src="/bibliotheca.svg"
          alt="Loading Bibliotheca"
          className="size-16 motion-safe:animate-pulse"
        />
      </main>
    );
  if (auth === "guest")
    return (
      <Login
        onAuthenticated={(token) => {
          setCsrfToken(token);
          setAuth("authenticated");
        }}
      />
    );

  return (
    <main className="min-h-screen">
      <header className="border-b bg-white/75 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] items-center gap-4 px-5 py-4">
          <img src="/bibliotheca.svg" alt="" className="size-10 shrink-0" />
          <div className="flex-1">
            <h1 className="text-lg font-semibold tracking-tight">
              Bibliotheca
            </h1>
            <p className="text-xs text-muted-foreground">
              Private catalog and controlled sharing
            </p>
          </div>
          <Button
            variant="ghost"
            onClick={() => setMcpSetupOpen(true)}
            aria-label="Access settings"
            title="Access settings"
          >
            <Link2 className="h-4 w-4" />
            <span className="hidden sm:inline">Access settings</span>
          </Button>
          <Button
            variant="ghost"
            onClick={async () => {
              await api("/api/logout", { method: "POST" });
              setAuth("guest");
            }}
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </div>
      </header>
      <div className="mx-auto max-w-[1500px] space-y-5 p-5 lg:p-8">
        {notice && (
          <div
            role="alert"
            className="flex items-center justify-between rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            <span>{notice}</span>
            <button onClick={() => setNotice("")}>Dismiss</button>
          </div>
        )}
        <section className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <div className="flex-1">
            <p className="mb-1 text-sm font-medium">Search catalog</p>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Title, slug, or HTML/Markdown text"
                aria-label="Search catalog"
              />
            </div>
          </div>
          <label className="grid min-w-56 gap-1 text-sm font-medium">
            Folder
            <Select
              value={folderFilter}
              onChange={(event) => setFolderFilter(event.target.value)}
            >
              <option value="">All folders</option>
              <option value="unfiled">Unfiled</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </Select>
          </label>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setFoldersOpen(true)}>
              <FolderCog className="h-4 w-4" />
              Folders
            </Button>
            <Button onClick={() => setUploadOpen(true)}>
              <FilePlus2 className="h-4 w-4" />
              Publish
            </Button>
          </div>
        </section>
        <Card className="overflow-hidden bg-white/90">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Artifacts</CardTitle>
              <CardDescription>
                {artifacts.length} result{artifacts.length === 1 ? "" : "s"}
              </CardDescription>
            </div>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => void refresh()}
              aria-label="Refresh"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
            </Button>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            {artifacts.length ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <SortableHeader
                      label="Title"
                      sortKey="title"
                      activeKey={sortKey}
                      direction={sortDirection}
                      onSort={changeSort}
                    />
                    <th>
                      <span className="table-heading">Type</span>
                    </th>
                    <SortableHeader
                      label="Size"
                      sortKey="size"
                      activeKey={sortKey}
                      direction={sortDirection}
                      onSort={changeSort}
                    />
                    <SortableHeader
                      label="Visibility"
                      sortKey="visibility"
                      activeKey={sortKey}
                      direction={sortDirection}
                      onSort={changeSort}
                    />
                    <SortableHeader
                      label="Folder"
                      sortKey="folder"
                      activeKey={sortKey}
                      direction={sortDirection}
                      onSort={changeSort}
                    />
                    <SortableHeader
                      label="Updated"
                      sortKey="updated"
                      activeKey={sortKey}
                      direction={sortDirection}
                      onSort={changeSort}
                    />
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedArtifacts.map((artifact) => (
                    <tr key={artifact.id}>
                      <td>
                        <div className="font-medium">{artifact.title}</div>
                        <code className="text-xs text-muted-foreground">
                          {artifact.slug}
                        </code>
                      </td>
                      <td>
                        <Badge variant="outline">{artifact.fileType}</Badge>
                      </td>
                      <td className="whitespace-nowrap text-sm text-muted-foreground">
                        {sizeLabel(artifact.sizeBytes)}
                      </td>
                      <td>
                        <Badge
                          variant={artifact.shared ? "success" : "secondary"}
                        >
                          {artifact.shared ? "Shared" : "Private"}
                        </Badge>
                        {artifact.commentsEnabled && (
                          <div className="mt-1 text-xs text-muted-foreground">
                            Guest comments
                          </div>
                        )}
                      </td>
                      <td>
                        <Select
                          className="h-9 min-w-36"
                          value={artifact.folderId ?? ""}
                          onChange={(event) =>
                            void moveArtifact(artifact, event.target.value)
                          }
                          aria-label={`Folder for ${artifact.title}`}
                        >
                          <option value="">Unfiled</option>
                          {folders.map((folder) => (
                            <option key={folder.id} value={folder.id}>
                              {folder.name}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="whitespace-nowrap text-sm text-muted-foreground">
                        {new Date(artifact.updatedAt).toLocaleString()}
                      </td>
                      <td>
                        <div className="flex justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => void openPreview(artifact)}
                            aria-label={`Preview ${artifact.title}`}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => setRenameArtifact(artifact)}
                            aria-label={`Rename ${artifact.title}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => setReplaceArtifact(artifact)}
                            aria-label={`Replace ${artifact.title}`}
                          >
                            <Upload className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => openDetails(artifact, "share")}
                            aria-label={`Share ${artifact.title}`}
                          >
                            <Share2 className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => openDetails(artifact, "comments")}
                            aria-label={`Comments for ${artifact.title}`}
                          >
                            <MessageSquare className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() =>
                              setConfirmation({
                                title: `Delete ${artifact.title}?`,
                                description:
                                  "The file, share link, and comments will be permanently deleted.",
                                actionLabel: "Delete artifact",
                                destructive: true,
                                run: async () => {
                                  await api(`/api/artifacts/${artifact.id}`, {
                                    method: "DELETE",
                                  });
                                  await refresh();
                                },
                              })
                            }
                            aria-label={`Delete ${artifact.title}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="grid place-items-center gap-3 px-6 py-20 text-center">
                <img
                  src="/bibliotheca.svg"
                  alt=""
                  className="size-16 opacity-25"
                />
                <div>
                  <p className="font-medium">No artifacts found</p>
                  <p className="text-sm text-muted-foreground">
                    Publish a file or change the current filters.
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      <McpSetupDialog
        open={mcpSetupOpen}
        onOpenChange={setMcpSetupOpen}
        api={api}
      />
      <UploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        folders={folders}
        api={api}
        onDone={refresh}
      />
      <RenameDialog
        artifact={renameArtifact}
        onOpenChange={(value) => !value && setRenameArtifact(null)}
        api={api}
        onDone={refresh}
      />
      <ReplaceDialog
        artifact={replaceArtifact}
        onOpenChange={(value) => !value && setReplaceArtifact(null)}
        api={api}
        onDone={refresh}
      />
      <PreviewDialog
        artifact={previewArtifact}
        url={previewUrl}
        onOpenChange={(value) => {
          if (!value) {
            const url = new URL(window.location.href);
            url.searchParams.delete("view");
            window.history.replaceState(null, "", url);
            setPreviewArtifact(null);
            setPreviewUrl(null);
          }
        }}
      />
      <ShareDialog
        artifact={detailArtifact}
        details={details}
        open={detailMode === "share"}
        onOpenChange={(value) => !value && closeDetails()}
        api={api}
        refreshDetails={refreshDetails}
        confirm={setConfirmation}
      />
      <CommentsDialog
        artifact={detailArtifact}
        details={details}
        open={detailMode === "comments"}
        onOpenChange={(value) => !value && closeDetails()}
        api={api}
        refreshDetails={refreshDetails}
        confirm={setConfirmation}
      />
      <FoldersDialog
        open={foldersOpen}
        onOpenChange={setFoldersOpen}
        folders={folders}
        api={api}
        refresh={refresh}
        confirm={setConfirmation}
      />
      <ConfirmDialog
        confirmation={confirmation}
        onClose={() => setConfirmation(null)}
      />
    </main>
  );
}
