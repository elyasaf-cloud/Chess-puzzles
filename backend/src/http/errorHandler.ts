import type { ErrorRequestHandler, RequestHandler } from "express";
import { AppError, type ErrorResponseBody } from "./errors.js";

/** Maximum size of a JSON request body. Our requests are tiny (a chess move); this blocks abuse. */
export const JSON_BODY_LIMIT = "10kb";

/** Answers requests that matched no route with the standard 404 error body. */
export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, "NOT_FOUND", "The requested resource does not exist."));
};

/**
 * The single place where errors become HTTP responses. Registered last in app.ts.
 *
 * Express 5 forwards errors here from synchronous code AND from rejected promises in async
 * handlers, so route handlers can simply `throw` (Express 4 needed a wrapper for async code).
 *
 *  - AppError: the client receives its status, code and message.
 *  - Errors from express.json() (invalid JSON, body too large): mapped to 400 / 413.
 *  - Anything else is a bug: the client gets a generic 500 without internal details,
 *    and the full error (with stack trace) goes to the log.
 */
export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  // If part of the response was already sent, Express must close the connection itself.
  if (res.headersSent) {
    next(error);
    return;
  }

  const appError = toAppError(error);
  if (appError.status >= 500) {
    req.log.error({ err: error }, "Unhandled error while processing request");
  }

  const body: ErrorResponseBody = {
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details ? { details: appError.details } : {}),
      // Always a string: createHttpLogger generates it with randomUUID().
      requestId: typeof req.id === "string" ? req.id : "unknown",
    },
  };
  res.status(appError.status).json(body);
};

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  // express.json() reports problems as errors with a "type" field (from the body-parser package).
  const bodyParserType = isObject(error) && typeof error.type === "string" ? error.type : undefined;
  if (bodyParserType === "entity.parse.failed") {
    return new AppError(400, "VALIDATION_ERROR", "The request body is not valid JSON.");
  }
  if (bodyParserType === "entity.too.large") {
    return new AppError(413, "PAYLOAD_TOO_LARGE", "The request body is too large.");
  }
  if (bodyParserType !== undefined) {
    return new AppError(400, "VALIDATION_ERROR", "The request body could not be read.");
  }

  return new AppError(500, "INTERNAL", "An unexpected error occurred.");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
