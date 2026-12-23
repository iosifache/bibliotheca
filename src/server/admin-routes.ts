import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import multer from "multer";
import { z } from "zod";
import { placeholder, type AppConfig } from "./config.js";
import { ArtifactError, type ArtifactRepository } from "./artifacts.js";
import {
  AdminSessionService,
  FixedWindowRateLimiter,
  type AdminSession,
} from "./auth.js";
import { CommentRepository, SharingService } from "./sharing.js";
import {
  acceptedOrigins,
  noStore,
  requireOrigin,
  serializeArtifact,
} from "./http.js";

const credentialsSchema = z
  .object({ password: z.string().min(1).max(1024) })
  .strict();
const artifactUpdateSchema = z
  .object({
    title: z.string().optional(),
    slug: z.string().optional(),
    folderId: z.string().uuid().nullable().optional(),
  })
  .strict();
const shareSchema = z
  .object({ commentsEnabled: z.boolean().default(false) })
  .strict();
const folderSchema = z.object({ name: z.string() }).strict();
const commentSchema = z.object({ body: z.string() }).strict();

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new ArtifactError("invalid_request", "Request body is invalid");
  return result.data;
}

function clientKey(request: Request): string {
  return request.ip || request.socket.remoteAddress || "unknown";
}

function routeParameter(value: string | string[] | undefined): string {
  if (typeof value !== "string")
    throw new ArtifactError("invalid_route", "Route parameter is invalid");
  return value;
}

export interface AdminRouterDependencies {
  config: AppConfig;
  artifacts: ArtifactRepository;
  sessions: AdminSessionService;
  sharing: SharingService;
  comments: CommentRepository;
}

export function createAdminApi(
  dependencies: AdminRouterDependencies,
): express.Router {
  const { config, artifacts, sessions, sharing, comments } = dependencies;
  const router = express.Router();
  const loginLimiter = new FixedWindowRateLimiter(5, 15 * 60 * 1000);
  const globalLoginLimiter = new FixedWindowRateLimiter(25, 15 * 60 * 1000);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.uploadLimitBytes,
      files: 1,
      fields: 8,
      fieldSize: 16 * 1024,
    },
  });
  const adminOrigins = acceptedOrigins(
    config.adminOrigin,
    !config.cookieSecure,
  );
  const adminCookieName = config.cookieSecure
    ? "__Host-admin"
    : "bibliotheca_admin";
  const cookieOptions = {
    secure: config.cookieSecure,
    httpOnly: true,
    sameSite: "strict" as const,
    path: "/",
    maxAge: config.sessionTtlSeconds * 1000,
  };

  router.use(noStore);
  router.post(
    "/login",
    requireOrigin(adminOrigins),
    (request, response, next) => {
      const clientLimit = loginLimiter.consume(clientKey(request));
      const globalLimit = globalLoginLimiter.consume("admin-account");
      const limit = !clientLimit.allowed ? clientLimit : globalLimit;
      if (!limit.allowed) {
        response.setHeader("Retry-After", String(limit.retryAfterSeconds));
        response.status(429).json({
          error: {
            code: "rate_limited",
            message: "Too many sign-in attempts",
          },
        });
        return;
      }
      next();
    },
    express.json({ limit: "8kb", inflate: false }),
    (request, response) => {
      const { password } = parse(credentialsSchema, request.body);
      if (!sessions.verifyPassword(password)) {
        response.status(401).json({
          error: {
            code: "invalid_credentials",
            message: "Invalid credentials",
          },
        });
        return;
      }
      sessions.destroy(
        request.cookies?.[adminCookieName] as string | undefined,
      );
      const session = sessions.create();
      response.cookie(adminCookieName, session.sessionToken, cookieOptions);
      response.json({
        csrfToken: session.csrfToken,
        expiresAt: session.expiresAt,
      });
    },
  );

  router.use((request: Request, response: Response, next: NextFunction) => {
    const session = sessions.authenticate(
      request.cookies?.[adminCookieName] as string | undefined,
    );
    if (!session) {
      response.status(401).json({
        error: {
          code: "authentication_required",
          message: "Authentication required",
        },
      });
      return;
    }
    response.locals.adminSession = session;
    next();
  });

  router.get("/session", (_request, response) => {
    const session = response.locals.adminSession as AdminSession;
    response.json({
      csrfToken: sessions.rotateCsrf(session),
      expiresAt: session.expiresAt,
    });
  });

  router.get("/mcp-configuration", (_request, response) => {
    response.json({ tokens: sessions.listTokens() });
  });

  router.use((request, response, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) {
      next();
      return;
    }
    if (!adminOrigins.includes(request.get("origin") ?? "")) {
      response.status(403).json({
        error: {
          code: "invalid_origin",
          message: "Request origin is not allowed",
        },
      });
      return;
    }
    const session = response.locals.adminSession as AdminSession;
    if (!sessions.validateCsrf(session, request.get("x-csrf-token"))) {
      response.status(403).json({
        error: { code: "invalid_csrf", message: "CSRF validation failed" },
      });
      return;
    }
    next();
  });

  router.use(express.json({ limit: "64kb", strict: true }));
  router.post("/tokens", (request, response) => {
    const { name } = parse(
      z.object({ name: z.string().trim().min(1).max(64) }).strict(),
      request.body,
    );
    response.status(201).json(sessions.addToken(name));
  });
  router.delete("/tokens/:id", (request, response) => {
    sessions.revokeToken(request.params.id);
    response.status(204).end();
  });
  router.post("/password", (request, response) => {
    const input = parse(
      z
        .object({
          current: z.string().min(1).max(1024),
          password: z
            .string()
            .min(12)
            .max(1024)
            .refine((v) => !!v.trim() && !placeholder(v)),
        })
        .strict(),
      request.body,
    );
    if (!loginLimiter.consume(clientKey(request)).allowed) {
      response.status(429).json({ error: { message: "Try again later" } });
      return;
    }
    if (!sessions.verifyPassword(input.current)) {
      response
        .status(403)
        .json({ error: { message: "Incorrect current password" } });
      return;
    }
    sessions.changePassword(input.password);
    response.clearCookie(adminCookieName, cookieOptions);
    response.status(204).end();
  });

  router.post("/logout", (request, response) => {
    sessions.destroy(request.cookies?.[adminCookieName] as string | undefined);
    response.clearCookie(adminCookieName, cookieOptions);
    response.status(204).end();
  });

  router.get("/artifacts", (request, response) => {
    const search =
      typeof request.query.search === "string"
        ? request.query.search
        : undefined;
    const folder =
      typeof request.query.folder === "string"
        ? request.query.folder
        : undefined;
    response.json({
      artifacts: artifacts
        .listArtifacts({ search, folder })
        .map(serializeArtifact),
    });
  });

  router.post(
    "/artifacts",
    upload.single("file"),
    async (request, response) => {
      if (!request.file)
        throw new ArtifactError(
          "file_required",
          "One artifact file is required",
        );
      const artifact = await artifacts.createArtifact({
        title: String(request.body.title ?? ""),
        slug: String(request.body.slug ?? ""),
        folderId: request.body.folderId ? String(request.body.folderId) : null,
        file: {
          originalName: request.file.originalname,
          declaredMediaType: request.file.mimetype,
          contents: request.file.buffer,
        },
      });
      response.status(201).json({ artifact: serializeArtifact(artifact) });
    },
  );

  router.get("/artifacts/:id", (request, response) => {
    const artifact = artifacts.getArtifact(routeParameter(request.params.id));
    if (!artifact)
      throw new ArtifactError("artifact_not_found", "Artifact not found", 404);
    response.json({
      artifact: serializeArtifact(artifact),
      share: sharing.getShareDetails(artifact.id),
      comments: comments.list(artifact.id),
    });
  });

  router.patch("/artifacts/:id", (request, response) => {
    const input = parse(artifactUpdateSchema, request.body);
    response.json({
      artifact: serializeArtifact(
        artifacts.updateArtifact(routeParameter(request.params.id), input),
      ),
    });
  });

  router.post(
    "/artifacts/:id/replace",
    upload.single("file"),
    async (request, response) => {
      if (!request.file)
        throw new ArtifactError(
          "file_required",
          "One artifact file is required",
        );
      const artifact = await artifacts.replaceArtifact(
        routeParameter(request.params.id),
        {
          originalName: request.file.originalname,
          declaredMediaType: request.file.mimetype,
          contents: request.file.buffer,
        },
      );
      response.json({ artifact: serializeArtifact(artifact) });
    },
  );

  router.delete("/artifacts/:id", async (request, response) => {
    await artifacts.deleteArtifact(routeParameter(request.params.id));
    response.status(204).end();
  });

  router.post("/artifacts/:id/preview-grant", (request, response) => {
    response
      .status(201)
      .json(sharing.createPreviewGrant(routeParameter(request.params.id)));
  });

  router.post("/artifacts/:id/share", (request, response) => {
    const { commentsEnabled } = parse(shareSchema, request.body);
    response.status(201).json({
      share: sharing.enableShare(
        routeParameter(request.params.id),
        commentsEnabled ?? false,
      ),
    });
  });

  router.patch("/artifacts/:id/share", (request, response) => {
    const { commentsEnabled } = parse(shareSchema, request.body);
    response.json({
      share: sharing.enableShare(
        routeParameter(request.params.id),
        commentsEnabled ?? false,
      ),
    });
  });

  router.delete("/artifacts/:id/share", (request, response) => {
    sharing.revokeShare(routeParameter(request.params.id));
    response.status(204).end();
  });

  router.post("/artifacts/:id/comments", (request, response) => {
    const { body } = parse(commentSchema, request.body);
    response.status(201).json({
      comment: comments.add(
        routeParameter(request.params.id),
        "owner",
        "Owner",
        body,
      ),
    });
  });

  router.delete("/comments/:id", (request, response) => {
    comments.delete(routeParameter(request.params.id));
    response.status(204).end();
  });

  router.get("/folders", (_request, response) => {
    response.json({ folders: artifacts.listFolders() });
  });

  router.post("/folders", (request, response) => {
    const { name } = parse(folderSchema, request.body);
    response.status(201).json({ folder: artifacts.createFolder(name) });
  });

  router.patch("/folders/:id", (request, response) => {
    const { name } = parse(folderSchema, request.body);
    response.json({
      folder: artifacts.renameFolder(routeParameter(request.params.id), name),
    });
  });

  router.delete("/folders/:id", (request, response) => {
    artifacts.deleteFolder(routeParameter(request.params.id));
    response.status(204).end();
  });

  return router;
}
