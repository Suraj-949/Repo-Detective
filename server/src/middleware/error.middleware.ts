import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { Prisma } from "../../generated/prisma/client.js";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";

interface ErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

function validationDetails(error: ZodError): unknown {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
    code: issue.code,
  }));
}

function normalizeError(error: unknown): { status: number; body: ErrorBody } {
  if (error instanceof HttpError) {
    return {
      status: error.statusCode,
      body: {
        success: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      },
    };
  }

  if (error instanceof ZodError) {
    return {
      status: 400,
      body: {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
          details: validationDetails(error),
        },
      },
    };
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2025":
        return {
          status: 404,
          body: {
            success: false,
            error: { code: "RESOURCE_NOT_FOUND", message: "The requested resource was not found." },
          },
        };
      case "P2002":
        return {
          status: 409,
          body: {
            success: false,
            error: {
              code: "DUPLICATE_RESOURCE",
              message: "A resource with the same unique value already exists.",
            },
          },
        };
      case "P2003":
      case "P2014":
        return {
          status: 400,
          body: {
            success: false,
            error: {
              code: "INVALID_RELATION",
              message: "The request references an invalid related resource.",
            },
          },
        };
      case "P2024":
        return {
          status: 503,
          body: {
            success: false,
            error: {
              code: "DATABASE_UNAVAILABLE",
              message: "The database is temporarily unavailable. Please retry shortly.",
            },
          },
        };
      default:
        return {
          status: 500,
          body: {
            success: false,
            error: {
              code: "INTERNAL_SERVER_ERROR",
              message: "An unexpected database error occurred.",
            },
          },
        };
    }
  }

  if (error instanceof Prisma.PrismaClientInitializationError) {
    return {
      status: 503,
      body: {
        success: false,
        error: {
          code: "DATABASE_UNAVAILABLE",
          message: "The database is currently unavailable.",
        },
      },
    };
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return {
      status: 500,
      body: {
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "An unexpected server error occurred.",
        },
      },
    };
  }

  if (error instanceof SyntaxError && "body" in error) {
    return {
      status: 400,
      body: {
        success: false,
        error: { code: "INVALID_JSON", message: "Request body contains invalid JSON." },
      },
    };
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    (error as { type?: unknown }).type === "entity.too.large"
  ) {
    return {
      status: 413,
      body: {
        success: false,
        error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large." },
      },
    };
  }

  return {
    status: 500,
    body: {
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred.",
      },
    },
  };
}

export function errorMiddleware(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  const { status, body } = normalizeError(error);

  if (status >= 500) {
    // Server-side diagnostics only. Stack traces, SQL and credentials are
    // never sent to clients.
    if (env.NODE_ENV === "development" && error instanceof Error) {
      console.error(`[error] ${req.method} ${req.originalUrl}`, error);
    } else {
      const message = error instanceof Error ? error.message : "Unknown error";
      console.error(`[error] ${req.method} ${req.originalUrl}: ${message}`);
    }
  }

  res.status(status).json(body);
}
