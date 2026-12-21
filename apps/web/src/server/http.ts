import "server-only";
import { DomainError, toHttpStatus, ValidationError } from "@billbuddy/core";
import { z } from "zod";

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/**
 * Wrap a route handler so typed domain errors become JSON with the right HTTP status.
 * Unknown errors become a generic 500; only the error name is logged (never request data).
 */
export function handleRoute<C>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof DomainError) {
        const fields = err instanceof ValidationError && err.fields.length ? err.fields : undefined;
        return Response.json(
          { error: { code: err.code, message: err.message, fields } },
          { status: toHttpStatus(err.code) },
        );
      }
      if (err instanceof z.ZodError) {
        return Response.json(
          { error: { code: "VALIDATION", message: "Invalid request", issues: err.issues } },
          { status: 400 },
        );
      }
      console.error("Unhandled route error", err instanceof Error ? err.name : typeof err);
      return Response.json(
        { error: { code: "INTERNAL", message: "Something went wrong" } },
        { status: 500 },
      );
    }
  };
}
