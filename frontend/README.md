# Frontend

The ChessDaily website: HTML, CSS and plain JavaScript, served by Nginx.

**Now:** a landing page that calls `GET /api/health` and shows the result.

## Files

| File | Purpose |
|---|---|
| `public/` | Copied to the site as is: `index.html`, icon |
| `src/main.js` | JavaScript entry point |
| `src/api/client.js` | The only code that calls the backend |
| `src/styles/main.css` | Styles, with light and dark colors |
| `build.mjs` | Builds the site into `dist/` using esbuild |
| `nginx/default.conf` | Web server rules: caching, security headers, page fallback |
| `nginx/40-configure-api-proxy.sh` | Turns the `/api/` proxy on or off at container start |
| `Dockerfile` | Builds the site with Node.js, then serves it from an Nginx image |

## Run

From the repository root:

```bash
docker compose up --build              # everything
docker compose up --build -d frontend  # apply frontend changes
```

`npm ci && npm run build` in this directory checks the build alone. npm may warn that esbuild's install script was not run. That is harmless: the build works without it.

There are no automated frontend tests yet; Playwright smoke tests come in Step 10.

## Configuration

| Variable | Example | Purpose |
|---|---|---|
| `BACKEND_UPSTREAM` | `http://backend:3000` | Where Nginx forwards `/api/*`. If unset, the proxy is off and `/api/*` returns 404 (AWS, where the load balancer routes) |

## How Nginx answers

| Request | Answer | Browser caching |
|---|---|---|
| `/healthz` | `ok`, without contacting the backend | – |
| `/api/*` | Forwarded to the backend | – |
| `/assets/*` | The file, or 404 | One year |
| An existing file, such as `/favicon.svg` | The file | Checked for changes on every use |
| Anything else, such as `/today` | `index.html`; page addresses are handled in JavaScript | Checked for changes on every use |

**Why assets can be cached for a year:** the build puts a hash of the content in each name (`main-AB12CD34.js`). New content means a new name, so an old copy is never used by mistake.

**Security headers:** the Content-Security-Policy allows scripts and styles only from this site. Inline `<script>` and `style="..."` are therefore blocked; put code in `src/`.
