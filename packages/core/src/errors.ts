/**
 * Typed domain errors. Route handlers map `code` to an HTTP status;
 * nothing here knows about HTTP itself, so core stays framework-free.
 */
export type DomainErrorCode =
  "VALIDATION" | "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED";

const HTTP_STATUS: Record<DomainErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
};

/** The single place error codes become HTTP statuses (used by route handlers). */
export function toHttpStatus(code: DomainErrorCode): number {
  return HTTP_STATUS[code];
}

export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export class ValidationError extends DomainError {
  constructor(message: string) {
    super("VALIDATION", message);
  }
}

export class NotFoundError extends DomainError {
  constructor(message: string) {
    super("NOT_FOUND", message);
  }
}

/** No valid session. */
export class UnauthenticatedError extends DomainError {
  constructor(message = "Sign in required") {
    super("UNAUTHENTICATED", message);
  }
}

/** Signed in, but not allowed to touch this resource. */
export class ForbiddenError extends DomainError {
  constructor(message: string) {
    super("FORBIDDEN", message);
  }
}

export class ConflictError extends DomainError {
  constructor(message: string) {
    super("CONFLICT", message);
  }
}

/** Too many requests in a window (e.g. 60 uploads an hour per workspace). */
export class RateLimitedError extends DomainError {
  constructor(message: string) {
    super("RATE_LIMITED", message);
  }
}
