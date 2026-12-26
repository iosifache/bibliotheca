import { LoginForm } from "@/components/LoginForm";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  FileText,
  CodeXml,
  MessageSquare,
  FolderOpen,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import "@/styles.css";
import "./reader.css";
import logo from "../src/client/public/bibliotheca.svg?inline";
import { catalog, preview } from "./catalog";

const samplePassword = "bibliotheca-demo";

export default function Demo() {
  const [signedIn, setSignedIn] = useState(false);
  if (!signedIn)
    return (
      <LoginForm
        logo={logo}
        label="Demo password"
        initialPassword={samplePassword}
        description={
          <>
            Read-only demo · The password is filled in for you.
            <br />
            Select <strong>Sign in</strong> to explore the sample library.
          </>
        }
        signIn={(password) => {
          if (password !== samplePassword)
            throw new Error("Use the demo password “" + samplePassword + "”.");
          setSignedIn(true);
        }}
      />
    );
  return <Reader onSignOut={() => setSignedIn(false)} />;
}

function Reader({ onSignOut }: { onSignOut: () => void }) {
  const [item, select] = useState(
    catalog.find((i) => i.slug === location.hash.slice(1)) ?? catalog[0],
  );
  const [revision, setRevision] = useState(item.versions.length);
  const [search, setSearch] = useState("");
  const [folder, setFolder] = useState(item.folder);
  const [comments, toggle] = useState(false);
  const items = catalog.filter(
    (i) =>
      (search.trim() || i.folder === folder) &&
      [i.title, i.format, i.slug]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return (
    <div className="reader">
      <header>
        <img src={logo} alt="" width="30" />
        <strong>Bibliotheca</strong>
        <span>Read-only demo</span>
        <a href="https://github.com/iosifache/bibliotheca">
          GitHub <ArrowUpRight size={15} />
        </a>
        <Button variant="ghost" size="sm" onClick={onSignOut}>
          Sign out
        </Button>
      </header>
      <div className="layout">
        <aside>
          <h2>Artifacts</h2>
          <div className="filters">
            <Input
              type="search"
              aria-label="Search artifacts"
              placeholder="Search artifacts"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="flex gap-2">
              {Array.from(new Set(catalog.map((i) => i.folder))).map((name) => (
                <Button
                  variant={folder === name && !search ? "default" : "outline"}
                  size="sm"
                  key={name}
                  onClick={() => {
                    setFolder(name);
                    setSearch("");
                  }}
                >
                  <FolderOpen size={14} />
                  {name}
                </Button>
              ))}
            </div>
          </div>
          <nav>
            {items.map((i) => (
              <button
                key={i.slug}
                aria-pressed={i === item}
                onClick={() => {
                  setFolder(i.folder);
                  select(i);
                  setRevision(i.versions.length);
                  toggle(false);
                  history.replaceState(null, "", "#" + i.slug);
                }}
              >
                {i.format === "HTML" ? (
                  <CodeXml size={18} />
                ) : (
                  <FileText size={18} />
                )}
                <span>
                  {i.title}
                  <small>
                    {i.format} · {i.folder}
                  </small>
                </span>
              </button>
            ))}
            {!items.length && <p>No matching artifacts</p>}
          </nav>
          <p>
            <FolderOpen size={16} /> Explore sample files and comments. Changes
            stay in this tab.
          </p>
        </aside>
        <main>
          <div className="tools">
            <h1>{item.title}</h1>
            <Select
              aria-label="Revision"
              value={revision}
              onChange={(e) => setRevision(Number(e.target.value))}
            >
              {item.versions.map((_, i) => (
                <option key={i} value={i + 1}>
                  Revision {i + 1}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              variant="outline"
              aria-expanded={comments}
              onClick={() => toggle(!comments)}
            >
              <MessageSquare size={16} /> Comments ({item.comments.length})
            </Button>
          </div>
          <div className="viewer">
            <iframe
              key={item.slug + revision}
              title="Artifact preview"
              sandbox={item.format === "HTML" ? "allow-scripts" : ""}
              srcDoc={preview(item.versions[revision - 1], item.format)}
            />
            {comments && (
              <section aria-label="Example comments">
                <h2>Comments</h2>
                {item.comments.map((c, i) => (
                  <div key={c}>
                    <strong>{i ? "Owner" : "Alex · Guest"}</strong>
                    <p>{c}</p>
                  </div>
                ))}
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Demo />);
