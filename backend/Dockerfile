# Multi-stage build: only the last stage becomes the image we run, so the compiler and
# development dependencies stay out of it.

FROM node:26.15.1-alpine3.24 AS base
WORKDIR /app
# Copied before the source code so Docker can reuse the installed-dependencies layer
# until the dependencies themselves change.
COPY package.json package-lock.json ./

# --- Compile TypeScript to dist/ ---
FROM base AS build
# "npm ci" installs exactly what package-lock.json says and fails if it is out of date.
RUN npm ci
# tsconfig.build.json compiles src/ only; it extends tsconfig.json.
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# --- Production dependencies only ---
FROM base AS prod-deps
RUN npm ci --omit=dev

# --- Runtime image ---
FROM node:26.15.1-alpine3.24 AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Run as the unprivileged user that the Node image provides, not as root.
USER node
EXPOSE 3000
# Start node directly, not through npm, so that it receives SIGTERM itself.
# The same image also runs one-off commands with a different command, e.g. the
# "migrate" container: node dist/cli/migrate.js
CMD ["node", "--enable-source-maps", "dist/server.js"]
