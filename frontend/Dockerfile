# --- Build the website with Node.js ---
FROM node:26.15.1-alpine3.24 AS build
WORKDIR /app
# Dependencies first, so Docker reuses this layer when only the source code changes.
COPY package.json package-lock.json ./
RUN npm ci
COPY build.mjs ./
COPY public ./public
COPY src ./src
RUN npm run build

# --- Serve it with Nginx. No Node.js in the final image. ---
# "unprivileged" is the official Nginx variant that runs as a non-root user.
FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/40-configure-api-proxy.sh /docker-entrypoint.d/
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
