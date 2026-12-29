/**
 * An error that is meant to reach the client.
 *
 * Services throw it ("this puzzle is closed" -> 409 DAY_CLOSED) and the central error
 * handler turns it into the standard JSON response described in docs/api.md.
 * Any other error is treated as a bug and becomes a generic 500 response.
 */
export class AppError extends Error {
  constructor(
    /** HTTP status code, e.g. 404. */
    readonly status: number,
    /** Stable, machine-readable code, e.g. "NOT_FOUND". The frontend switches on this. */
    readonly code: string,
    /** Human-readable explanation, safe to show to the user. */
    message: string,
    /** Optional extra information, e.g. which fields failed validation. */
    readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = "AppError";
  }
}

export interface ErrorDetail {
  /** Where the problem is, e.g. "body.move" or "query.date". */
  path: string;
  message: string;
}

/** The body of every error response: { "error": { ... } }. */
export interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
    /** Same value as the X-Request-Id response header; lets you find the request in the logs. */
    requestId: string;
  };
}
