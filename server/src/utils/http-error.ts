/**
 * An expected, client-facing error. Anything that is not an HttpError is
 * treated as an internal error by the error middleware and never leaks its
 * message to API consumers.
 */
export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message: string, code = "BAD_REQUEST", details?: unknown): HttpError {
  return new HttpError(400, code, message, details);
}

export function notFound(message: string, code = "NOT_FOUND", details?: unknown): HttpError {
  return new HttpError(404, code, message, details);
}

export function conflict(message: string, code = "CONFLICT", details?: unknown): HttpError {
  return new HttpError(409, code, message, details);
}

export function unprocessable(
  message: string,
  code = "UNPROCESSABLE_ENTITY",
  details?: unknown,
): HttpError {
  return new HttpError(422, code, message, details);
}
