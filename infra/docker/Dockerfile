# syntax=docker/dockerfile:1.7
# =============================================================================
# One multi-stage Dockerfile for the whole monorepo. Build from the REPO ROOT:
#
#   docker build -f infra/docker/Dockerfile --target api        -t jackstl-api .
#   docker build -f infra/docker/Dockerfile --target storefront -t jackstl-storefront .
#   docker build -f infra/docker/Dockerfile --target admin      -t jackstl-admin .
#   docker build -f infra/docker/Dockerfile --target tools      -t jackstl-tools .   # migrate / seed / create-admin
#
# docker-compose.prod.yml builds all four. Targets: api · storefront · admin · tools
# =============================================================================
ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-alpine AS base
RUN apk add --no-cache libc6-compat \
 && corepack enable
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1 CI=1

# ---- deps: install with manifests only so this layer is cached until a dependency changes
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/storefront/package.json apps/storefront/package.json
COPY apps/admin/package.json apps/admin/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# ---- build: compile shared → database (prisma generate) → api, storefront, admin
FROM deps AS build
COPY . .
# NEXT_PUBLIC_* values and the API rewrite target are compiled into the Next.js bundles, so they are build arguments.
ARG API_INTERNAL_URL=http://api:4000/api/v1
ARG NEXT_PUBLIC_STOREFRONT_URL=http://localhost:3000
ENV API_INTERNAL_URL=${API_INTERNAL_URL} \
    NEXT_PUBLIC_STOREFRONT_URL=${NEXT_PUBLIC_STOREFRONT_URL} \
    NEXT_STANDALONE=1 \
    NODE_OPTIONS=--max-old-space-size=3072
# one at a time: two `next build`s in parallel need several GB of RAM
RUN pnpm turbo run build --concurrency=1 \
      --filter=@jackstl/api --filter=@jackstl/storefront --filter=@jackstl/admin

# ---- tools: one-shot jobs (prisma migrate deploy, seed, create-admin). Keeps dev deps (prisma CLI, tsx).
FROM build AS tools
ENV NODE_ENV=production
WORKDIR /repo/packages/database
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

# ---- api-deploy: API + only its production dependencies, flattened to /out
FROM build AS api-deploy
RUN pnpm --filter @jackstl/api --prod deploy --legacy /out \
 && rm -rf /out/src /out/test /out/vitest*.ts /out/tsconfig.json /out/nest-cli.json

# ---- api runtime
FROM node:${NODE_VERSION}-alpine AS api
ENV NODE_ENV=production
WORKDIR /app
COPY --from=api-deploy --chown=node:node /out /app
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD wget -qO- http://127.0.0.1:${API_PORT:-4000}/api/v1/health >/dev/null || exit 1
CMD ["node", "dist/main.js"]

# ---- storefront runtime (Next standalone)
FROM node:${NODE_VERSION}-alpine AS storefront
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/storefront/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/storefront/.next/static ./apps/storefront/.next/static
COPY --from=build --chown=node:node /repo/apps/storefront/public ./apps/storefront/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3000/robots.txt >/dev/null || exit 1
CMD ["node", "apps/storefront/server.js"]

# ---- admin runtime (Next standalone)
FROM node:${NODE_VERSION}-alpine AS admin
ENV NODE_ENV=production PORT=3002 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/admin/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/admin/.next/static ./apps/admin/.next/static
COPY --from=build --chown=node:node /repo/apps/admin/public ./apps/admin/public
USER node
EXPOSE 3002
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3002/login >/dev/null || exit 1
CMD ["node", "apps/admin/server.js"]
