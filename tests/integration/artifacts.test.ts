import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  openDatabase,
  type SqliteDatabase,
} from "../../src/server/database.js";
import {
  ArtifactError,
  ArtifactRepository,
} from "../../src/server/artifacts.js";
import type { AppConfig } from "../../src/server/config.js";

let directory: string;
let database: SqliteDatabase;
let repository: ArtifactRepository;

function html(name: string, body: string) {
  return {
    originalName: name,
    contents: Buffer.from(body),
    declaredMediaType: "text/html",
  };
}

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "bibliotheca-"));
  const config: AppConfig = {
    port: 3000,
    dataDirectory: directory,
    adminOrigin: new URL("http://admin.localhost:3000"),
    contentOrigin: new URL("http://content.localhost:3000"),
    adminPassword: "password",
    mcpBearerToken: "mcp-token",
    encryptionKey: Buffer.alloc(32, 7),
    uploadLimitBytes: 1024 * 1024,
    storageLimitBytes: 2 * 1024 * 1024,
    sessionTtlSeconds: 3600,
    shareSessionTtlSeconds: 3600,
    cookieSecure: false,
    trustProxy: false,
  };
  database = openDatabase(directory);
  repository = new ArtifactRepository(database, config);
  await repository.initialize();
});

afterEach(async () => {
  database.close();
  await fs.rm(directory, { recursive: true, force: true });
});

describe("ArtifactRepository", () => {
  it("migrates the legacy database filename to Bibliotheca", async () => {
    database.close();
    const current = path.join(directory, "bibliotheca.sqlite");
    const legacy = path.join(directory, "artifact-library.sqlite");
    await fs.rename(current, legacy);
    database = openDatabase(directory);
    expect(await fs.stat(current)).toBeTruthy();
    await expect(fs.stat(legacy)).rejects.toThrow();
  });

  it("creates private artifacts and rejects duplicate slugs without overwriting", async () => {
    const artifact = await repository.createArtifact({
      title: "Quarterly report",
      slug: "quarterly-report",
      file: html("report.html", "<h1>Revenue</h1>"),
    });

    expect(artifact.shared).toBe(false);
    expect((await repository.readArtifactFile(artifact)).toString()).toContain(
      "Revenue",
    );

    await expect(
      repository.createArtifact({
        title: "Other report",
        slug: "quarterly-report",
        file: html("other.html", "<h1>Do not store</h1>"),
      }),
    ).rejects.toMatchObject({ code: "duplicate_slug", status: 409 });

    expect(repository.listArtifacts()).toHaveLength(1);
    expect(
      (
        await repository.readArtifactFile(repository.getArtifact(artifact.id)!)
      ).toString(),
    ).toContain("Revenue");
  });

  it("searches title, slug, and extracted safe HTML or Markdown text", async () => {
    await repository.createArtifact({
      title: "Operational Notes",
      slug: "weekly-operations",
      file: html(
        "notes.html",
        "<main>Visible turbine status</main><script>secretScriptTerm()</script>",
      ),
    });
    await repository.createArtifact({
      title: "Plan",
      slug: "release-plan",
      file: {
        originalName: "plan.md",
        contents: Buffer.from("# Launch\nTarget **Saturn**"),
      },
    });

    expect(repository.listArtifacts({ search: "operational" })).toHaveLength(1);
    expect(
      repository.listArtifacts({ search: "weekly-operations" }),
    ).toHaveLength(1);
    expect(repository.listArtifacts({ search: "turbine" })).toHaveLength(1);
    expect(repository.listArtifacts({ search: "saturn" })).toHaveLength(1);
    expect(
      repository.listArtifacts({ search: "secretScriptTerm" }),
    ).toHaveLength(0);
  });

  it("searches image and PDF metadata without indexing binary contents", async () => {
    await repository.createArtifact({
      title: "Satellite image",
      slug: "satellite-image",
      file: {
        originalName: "satellite.png",
        contents: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          "base64",
        ),
      },
    });
    await repository.createArtifact({
      title: "Board minutes",
      slug: "board-minutes",
      file: {
        originalName: "minutes.pdf",
        contents: Buffer.from("%PDF-1.4\nHiddenBinaryTerm\n%%EOF\n"),
      },
    });
    expect(repository.listArtifacts({ search: "satellite" })).toHaveLength(1);
    expect(repository.listArtifacts({ search: "board-minutes" })).toHaveLength(
      1,
    );
    expect(
      repository.listArtifacts({ search: "HiddenBinaryTerm" }),
    ).toHaveLength(0);
  });

  it("updates search text on replacement and preserves the previous file on database failure", async () => {
    const artifact = await repository.createArtifact({
      title: "Document",
      slug: "document",
      file: html("old.html", "old searchable phrase"),
    });
    await repository.replaceArtifact(
      artifact.id,
      html("new.html", "new searchable phrase"),
    );
    expect(repository.listArtifacts({ search: "old searchable" })).toHaveLength(
      0,
    );
    expect(repository.listArtifacts({ search: "new searchable" })).toHaveLength(
      1,
    );

    const beforeFailure = repository.getArtifact(artifact.id)!;
    const previousContents = await repository.readArtifactFile(beforeFailure);
    database.exec(
      "CREATE TRIGGER reject_replacement BEFORE UPDATE OF storage_path ON artifacts BEGIN SELECT RAISE(ABORT, 'forced failure'); END;",
    );

    await expect(
      repository.replaceArtifact(
        artifact.id,
        html("failed.html", "must not replace"),
      ),
    ).rejects.toThrow("forced failure");
    const afterFailure = repository.getArtifact(artifact.id)!;
    expect(afterFailure.storagePath).toBe(beforeFailure.storagePath);
    expect(await repository.readArtifactFile(afterFailure)).toEqual(
      previousContents,
    );
  });

  it("reserves aggregate storage across concurrent uploads", async () => {
    const contents = "x".repeat(800 * 1024);
    const results = await Promise.allSettled(
      ["one", "two", "three"].map((slug) =>
        repository.createArtifact({
          title: slug,
          slug,
          file: html(`${slug}.html`, contents),
        }),
      ),
    );
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(2);
    const rejected = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(rejected?.reason).toMatchObject({
      code: "storage_limit_exceeded",
      status: 413,
    });
    expect(
      repository
        .listArtifacts()
        .reduce((total, artifact) => total + artifact.sizeBytes, 0),
    ).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it("supports flat folders and leaves artifacts unfiled when a folder is deleted", async () => {
    const folder = repository.createFolder("Research");
    const artifact = await repository.createArtifact({
      title: "Filed",
      slug: "filed",
      folderId: folder.id,
      file: html("filed.html", "filed"),
    });
    expect(
      repository.listArtifacts({ folder: folder.id }).map((item) => item.id),
    ).toEqual([artifact.id]);

    repository.deleteFolder(folder.id);
    expect(repository.getArtifact(artifact.id)?.folderId).toBeNull();
    expect(
      repository.listArtifacts({ folder: "unfiled" }).map((item) => item.id),
    ).toEqual([artifact.id]);
  });

  it("validates formats, slugs, upload limits, and total storage limits", async () => {
    await expect(
      repository.createArtifact({
        title: "Bad slug",
        slug: "Bad Slug",
        file: html("valid.html", "valid"),
      }),
    ).rejects.toBeInstanceOf(ArtifactError);
    await expect(
      repository.createArtifact({
        title: "Fake image",
        slug: "fake-image",
        file: { originalName: "fake.png", contents: Buffer.from("not png") },
      }),
    ).rejects.toMatchObject({ code: "unsupported_file", status: 415 });
    await expect(
      repository.createArtifact({
        title: "NUL text",
        slug: "nul-text",
        file: html("nul.html", "valid\0hidden"),
      }),
    ).rejects.toMatchObject({ code: "invalid_text" });
    await expect(
      repository.createArtifact({
        title: "Malformed JPEG",
        slug: "malformed-jpeg",
        file: {
          originalName: "malformed.jpg",
          contents: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
        },
      }),
    ).rejects.toMatchObject({ code: "unsupported_file", status: 415 });
    await expect(
      repository.createArtifact({
        title: "Large",
        slug: "large",
        file: html("large.html", "x".repeat(1024 * 1024 + 1)),
      }),
    ).rejects.toMatchObject({ code: "upload_too_large", status: 413 });
  });
});
