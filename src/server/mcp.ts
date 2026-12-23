import project from "../../package.json" with { type: "json" };
import express, { type Request, type Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod/v4";
import type { AppConfig } from "./config.js";
import type { ArtifactRepository } from "./artifacts.js";
import type { AdminSessionService } from "./auth.js";
import { acceptedOrigins, serializeArtifact } from "./http.js";
import type { ExecutorUploadService } from "./uploads.js";

export interface McpDependencies {
  config: AppConfig;
  artifacts: ArtifactRepository;
  uploads: ExecutorUploadService;
  sessions: AdminSessionService;
}

function result(value: unknown) {
  const text = JSON.stringify(value);
  return { content: [{ type: "text" as const, text }] };
}

function toolError(
  error: unknown,
  fallbackCode: string,
  fallbackMessage: string,
) {
  const detail = error as { code?: string; message?: string };
  return {
    isError: true,
    ...result({
      error: {
        code: detail.code ?? fallbackCode,
        message: detail.message ?? fallbackMessage,
      },
    }),
  };
}

function validBase64(value: string): boolean {
  return Buffer.from(value, "base64").toString("base64") === value;
}

function createServer(dependencies: McpDependencies): McpServer {
  const { artifacts, config, uploads } = dependencies;
  const server = new McpServer({
    name: "bibliotheca",
    version: project.version,
  });

  server.registerTool(
    "list",
    {
      title: "List artifacts",
      description:
        "List private artifact metadata, optionally filtered by search text or folder ID. Use folder='unfiled' for artifacts without a folder.",
      inputSchema: {
        search: z.string().max(500).optional(),
        folder: z.string().max(100).optional(),
      },
    },
    async ({ search, folder }) =>
      result({
        artifacts: artifacts
          .listArtifacts({ search, folder })
          .map(serializeArtifact),
      }),
  );

  server.registerTool(
    "get",
    {
      title: "Get artifact",
      description:
        "Get private artifact metadata and file contents by artifact ID. Defaults to the latest revision; specify revision to retrieve an earlier version.",
      inputSchema: {
        id: z.string().uuid(),
        revision: z.number().int().positive().optional(),
      },
    },
    async ({ id, revision }) => {
      const artifact = artifacts.getArtifact(id);
      if (!artifact)
        return {
          isError: true,
          ...result({
            error: {
              code: "artifact_not_found",
              message: "Artifact not found",
            },
          }),
        };
      const selected =
        revision === undefined
          ? {
              artifact,
              contents: await artifacts.readArtifactFile(artifact),
              revision: artifact.revision,
            }
          : await artifacts.readArtifactRevision(id, revision);
      return result({
        artifact: {
          ...serializeArtifact(selected.artifact),
          revision: selected.revision,
        },
        revisions: artifacts.listArtifactRevisions(id),
        contentBase64: selected.contents.toString("base64"),
        text:
          selected.artifact.fileType === "html" ||
          selected.artifact.fileType === "markdown"
            ? selected.contents.toString("utf8")
            : undefined,
      });
    },
  );

  server.registerTool(
    "rename",
    {
      title: "Rename artifact",
      description:
        "Update an artifact's title and/or slug without changing its contents or revision history.",
      inputSchema: {
        id: z.string().uuid(),
        title: z.string().min(1).max(200).optional(),
        slug: z.string().min(1).max(100).optional(),
      },
    },
    async ({ id, title, slug }) => {
      if (title === undefined && slug === undefined)
        return toolError(
          { code: "invalid_request", message: "Provide a title or slug" },
          "invalid_request",
          "Provide a title or slug",
        );
      try {
        const artifact = artifacts.updateArtifact(id, { title, slug });
        return result({ artifact: serializeArtifact(artifact) });
      } catch (error) {
        return toolError(error, "rename_failed", "Artifact rename failed");
      }
    },
  );

  server.registerTool(
    "get_metadata",
    {
      title: "Get artifact metadata",
      description:
        "Get private artifact identity, visibility, byte count, and SHA-256 without file contents.",
      inputSchema: { id: z.string().uuid() },
    },
    async ({ id }) => {
      const artifact = artifacts.getArtifact(id);
      if (!artifact)
        return toolError(
          { code: "artifact_not_found", message: "Artifact not found" },
          "artifact_not_found",
          "Artifact not found",
        );
      return result({
        id: artifact.id,
        title: artifact.title,
        slug: artifact.slug,
        filename: artifact.originalName,
        fileType: artifact.fileType,
        folderId: artifact.folderId,
        visibility: artifact.shared ? "shared" : "private",
        privateUrl: `${config.adminOrigin.origin}/?view=${artifact.id}`,
        sizeBytes: artifact.sizeBytes,
        sha256: artifact.sha256,
        revision: artifact.revision,
      });
    },
  );

  server.registerTool(
    "prepare_upload",
    {
      title: "Prepare executor upload",
      description:
        "Prepare an idempotent, expiring PUT authenticated with the same bearer token for original artifact bytes.",
      inputSchema: {
        title: z.string().min(1).max(200),
        slug: z.string().min(1).max(100),
        filename: z.string().min(1).max(255),
        folderId: z.string().uuid().nullable().optional(),
        sizeBytes: z.number().int().positive(),
        sha256: z.string().regex(/^[A-Fa-f0-9]{64}$/),
        idempotencyKey: z.string().min(1).max(200),
      },
    },
    async (input) => {
      try {
        return result(uploads.prepare(input));
      } catch (error) {
        return toolError(
          error,
          "prepare_upload_failed",
          "Upload preparation failed",
        );
      }
    },
  );

  server.registerTool(
    "prepare_replace",
    {
      title: "Prepare artifact replacement",
      description:
        "Prepare an idempotent PUT authenticated with the same bearer token that creates a new revision of an existing artifact. The existing slug and URL remain unchanged.",
      inputSchema: {
        id: z.string().uuid(),
        filename: z.string().min(1).max(255),
        sizeBytes: z.number().int().positive(),
        sha256: z.string().regex(/^[A-Fa-f0-9]{64}$/),
        idempotencyKey: z.string().min(1).max(200),
      },
    },
    async ({ id, ...input }) => {
      try {
        return result(uploads.prepareReplacement({ ...input, artifactId: id }));
      } catch (error) {
        return toolError(
          error,
          "prepare_replace_failed",
          "Replacement preparation failed",
        );
      }
    },
  );

  server.registerTool(
    "get_upload_status",
    {
      title: "Get executor upload status",
      description:
        "Recover the authenticated caller's pending, failed, expired, or committed upload status without file contents.",
      inputSchema: { uploadId: z.string().uuid() },
    },
    async ({ uploadId }) => {
      try {
        return result(uploads.status(uploadId));
      } catch (error) {
        return toolError(error, "upload_status_failed", "Upload status failed");
      }
    },
  );

  server.registerTool(
    "publish",
    {
      title: "Publish private artifact",
      description:
        "Create one private artifact. This operation never enables sharing.",
      inputSchema: {
        title: z.string().min(1).max(200),
        slug: z.string().min(1).max(100),
        filename: z.string().min(1).max(255),
        contentBase64: z.string().min(1),
        folderId: z.string().uuid().nullable().optional(),
      },
    },
    async ({ title, slug, filename, contentBase64, folderId }) => {
      if (!validBase64(contentBase64))
        return {
          isError: true,
          ...result({
            error: {
              code: "invalid_base64",
              message: "contentBase64 is invalid",
            },
          }),
        };
      try {
        const artifact = await artifacts.createArtifact({
          title,
          slug,
          folderId,
          file: {
            originalName: filename,
            contents: Buffer.from(contentBase64, "base64"),
          },
        });
        return result({
          id: artifact.id,
          adminUrl: `${config.adminOrigin.origin}/?view=${artifact.id}`,
          private: true,
        });
      } catch (error) {
        return toolError(error, "publish_failed", "Publish failed");
      }
    },
  );

  return server;
}

export function createMcpRouter(dependencies: McpDependencies): express.Router {
  const router = express.Router();
  const adminOrigins = acceptedOrigins(
    dependencies.config.adminOrigin,
    !dependencies.config.cookieSecure,
  );

  router.use((request, response, next) => {
    const caller = dependencies.sessions.authenticateBearer(
      request.get("authorization"),
    );
    if (!caller) {
      response.setHeader("WWW-Authenticate", "Bearer");
      response.status(401).json({ error: "invalid_token" });
      return;
    }
    const origin = request.get("origin");
    if (origin && !adminOrigins.includes(origin)) {
      response.status(403).json({ error: "invalid_origin" });
      return;
    }
    response.locals.caller = caller;
    next();
  });

  router.post(
    "/",
    express.json({
      limit: Math.ceil(dependencies.config.uploadLimitBytes * 1.5),
      strict: true,
      type: ["application/json", "application/*+json"],
    }),
    async (request: Request, response: Response) => {
      const server = createServer({
        ...dependencies,
        uploads: dependencies.uploads.forCaller(response.locals.caller),
      });
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      let closed = false;
      const close = async () => {
        if (closed) return;
        closed = true;
        await transport.close();
        await server.close();
      };
      response.once("close", () => void close());
      try {
        await server.connect(transport);
        await transport.handleRequest(request, response, request.body);
      } catch {
        if (!response.headersSent) {
          response.status(500).json({
            jsonrpc: "2.0",
            error: { code: -32603, message: "Internal server error" },
            id: null,
          });
        }
      } finally {
        if (response.writableEnded) await close();
      }
    },
  );

  router.all("/", (_request, response) => {
    response.status(405).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed" },
      id: null,
    });
  });

  return router;
}
