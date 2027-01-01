import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ArtifactError, type ArtifactRecord } from "./artifacts.js";
import type { AppConfig } from "./config.js";

export function acceptedOrigins(origin: URL, allowHttp: boolean): string[] {
  const origins = [origin.origin];
  if (allowHttp && origin.protocol === "https:") {
    const httpOrigin = new URL(origin);
    httpOrigin.protocol = "http:";
    origins.push(httpOrigin.origin);
  }
  return origins;
}

export function requireOrigin(
  expectedOrigins: readonly string[],
): RequestHandler {
  return (request, response, next) => {
    if (!expectedOrigins.includes(request.get("origin") ?? "")) {
      response.status(403).json({
        error: {
          code: "invalid_origin",
          message: "Request origin is not allowed",
        },
      });
      return;
    }
    next();
  };
}

export function noStore(
  _request: Request,
  response: Response,
  next: NextFunction,
): void {
  response.setHeader("Cache-Control", "no-store");
  next();
}

export function commonHeaders(
  _request: Request,
  response: Response,
  next: NextFunction,
): void {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("X-DNS-Prefetch-Control", "off");
  response.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  );
  next();
}

export function adminCsp(config: AppConfig): RequestHandler {
  return (_request, response, next) => {
    const contentOrigins = acceptedOrigins(
      config.contentOrigin,
      !config.cookieSecure,
    ).join(" ");
    response.setHeader(
      "Content-Security-Policy",
      `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-src ${contentOrigins}; frame-ancestors 'none'; form-action 'self'`,
    );
    next();
  };
}

export function serializeArtifact(artifact: ArtifactRecord) {
  return {
    id: artifact.id,
    title: artifact.title,
    slug: artifact.slug,
    fileType: artifact.fileType,
    mediaType: artifact.mediaType,
    originalName: artifact.originalName,
    sizeBytes: artifact.sizeBytes,
    sha256: artifact.sha256,
    folderId: artifact.folderId,
    folderName: artifact.folderName,
    createdAt: artifact.createdAt,
    updatedAt: artifact.updatedAt,
    shared: artifact.shared,
    commentsEnabled: artifact.commentsEnabled,
    revision: artifact.revision,
  };
}

// Keep repository details out of the guest and preview serializers.
export function serializePrivateArtifact(artifact: ArtifactRecord) {
  return {
    ...serializeArtifact(artifact),
    repository: artifact.repository,
    source: artifact.source,
  };
}

export function errorHandler(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction,
): void {
  void _next;
  if (response.headersSent) return;
  if (error instanceof ArtifactError) {
    response
      .status(error.status)
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  const bodyError = error as { type?: string };
  if (
    bodyError?.type === "entity.parse.failed" ||
    bodyError?.type === "entity.too.large"
  ) {
    response.status(bodyError.type === "entity.too.large" ? 413 : 400).json({
      error: {
        code: "invalid_body",
        message: "Invalid or oversized request body",
      },
    });
    return;
  }
  if (bodyError?.type === "encoding.unsupported") {
    response.status(415).json({ error: { message: "Unsupported encoding" } });
    return;
  }
  const multerError = error as { code?: string; message?: string };
  if (multerError?.code?.startsWith("LIMIT_")) {
    const status = multerError.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    response.status(status).json({
      error: {
        code: multerError.code.toLowerCase(),
        message: multerError.message ?? "Upload rejected",
      },
    });
    return;
  }
  console.error(
    "Unhandled request error",
    error instanceof Error ? error.message : "unknown error",
  );
  response.status(500).json({
    error: { code: "internal_error", message: "Internal server error" },
  });
}
