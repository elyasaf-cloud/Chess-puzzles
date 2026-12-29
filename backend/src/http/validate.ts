import type { z } from "zod";
import { AppError } from "./errors.js";

/** Which part of the request is being validated; used as the prefix of error paths. */
export type InputLocation = "body" | "query" | "params";

/**
 * Validates untrusted request input against a zod schema and returns the typed result.
 *
 * On failure it throws a 400 VALIDATION_ERROR that lists every problem, for example
 * { "path": "body.move", "message": "Invalid string: must match pattern ..." }.
 *
 * Usage inside a route handler:
 *
 *   const body = parseInput(submitMoveSchema, req.body, "body");
 *
 * Why a function and not a middleware: in Express 5, req.query is read-only, so a middleware
 * could not replace it with the parsed value. Calling this in the handler also gives the
 * result its exact TypeScript type, with no casting.
 */
export function parseInput<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
  location: InputLocation,
): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) {
    return result.data;
  }

  const details = result.error.issues.map((issue) => ({
    path: [location, ...issue.path.map(String)].join("."),
    message: issue.message,
  }));
  throw new AppError(400, "VALIDATION_ERROR", "The request is invalid.", details);
}
