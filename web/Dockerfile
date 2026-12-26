# Pinned: pnpm 12 needs the corepack 0.34.5+ bundled here. Keep the Node major in
# step with NODE_VERSION in .github/workflows/ci.yml.
ARG NODE_IMAGE=node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f

# Dependencies stage
FROM ${NODE_IMAGE} AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
RUN corepack enable

# Fetch packages from the lockfile before copying the rest of the source
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack prepare --activate && pnpm fetch

COPY . .
RUN pnpm install --offline --frozen-lockfile

# Build stage
FROM ${NODE_IMAGE} AS builder
WORKDIR /app
RUN corepack enable

COPY --from=deps /app ./
RUN corepack prepare --activate

# Set environment variables for build
ENV NEXT_TELEMETRY_DISABLED 1
ENV NODE_ENV production

# Fixed at build time: the public address of the app, the address of its API, and
# whether search engines may list it. Unset, the code's own defaults apply.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_ALLOW_INDEXING

# Build the application
RUN pnpm run build

# Production stage
FROM ${NODE_IMAGE} AS runner
WORKDIR /app

# Apply Alpine security fixes released after the pinned image, and drop the package
# managers: the standalone server only needs node.
RUN apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules /opt/yarn-* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/yarnpkg

ENV NODE_ENV production
ENV NEXT_TELEMETRY_DISABLED 1

# Create non-root user
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copy built application
COPY --from=builder /app/public ./public

# Set the correct permission for prerender cache
RUN mkdir .next
RUN chown nextjs:nodejs .next

# Copy built application with correct permissions
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

ENV PORT 3000
ENV HOSTNAME "0.0.0.0"

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node healthcheck.js || exit 1

# Create a simple health check script
USER root
RUN echo 'const http = require("http"); \
const options = { \
  hostname: "localhost", \
  port: 3000, \
  path: "/api/health", \
  method: "GET", \
  timeout: 2000 \
}; \
const req = http.request(options, (res) => { \
  if (res.statusCode === 200) { \
    process.exit(0); \
  } else { \
    process.exit(1); \
  } \
}); \
req.on("error", () => process.exit(1)); \
req.on("timeout", () => process.exit(1)); \
req.end();' > healthcheck.js

USER nextjs

CMD ["node", "server.js"]
