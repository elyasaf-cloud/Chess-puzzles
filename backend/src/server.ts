import { createApp } from "./app.js";

// Entry point: starts the HTTP server and stops it cleanly.
// Validated configuration (zod) and structured logs (Pino) replace the simple
// versions below in Step 2.

const port = Number(process.env.PORT ?? 3000);

const server = createApp().listen(port, (error?: Error) => {
  // Startup errors arrive here. In plain Node.js they are emitted only as the server's
  // "error" event, but Express 5's app.listen() registers this callback for that event
  // (server.once("error", callback)), e.g. for a port already in use (EADDRINUSE).
  // An invalid PORT (e.g. "abc") is different: listen() throws synchronously before any
  // event. Step 2 prevents that by validating PORT (integer 1-65535) at startup.
  if (error) {
    console.error("Failed to start the server:", error);
    process.exit(1);
  }
  console.log(`Backend listening on port ${port}`);
});

/**
 * Docker and ECS send SIGTERM to stop a container and kill it if it is still running
 * after a grace period. close() stops accepting connections and lets running requests
 * finish; Node.js then exits by itself because nothing is left to do.
 */
function shutdown(signal: NodeJS.Signals): void {
  console.log(`Received ${signal}, shutting down`);
  server.close(() => console.log("Server closed"));
}

// "once": a second Ctrl+C falls back to the default behavior and exits immediately.
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
