// The only place that talks to the backend. Paths are relative ("/api/..."), so the browser
// calls the server the page came from and no backend address is configured anywhere.
// Access tokens and error mapping are added in Step 3.

const TIMEOUT_MS = 5000;

/**
 * Sends a GET request and returns the parsed JSON.
 * Throws if there is no answer in time or the status is not 2xx.
 */
export async function apiGet(path) {
  const response = await fetch(`/api${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`GET /api${path} returned ${response.status}`);
  }
  return response.json();
}
