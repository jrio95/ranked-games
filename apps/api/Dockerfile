# Build context: repository root.
#   docker build -f apps/api/Dockerfile -t ranked-api .

FROM node:24-slim AS base
RUN corepack enable
WORKDIR /repo

# 1. Keep only what the API needs: its workspace packages and a pruned lockfile.
FROM base AS prune
COPY . .
RUN pnpm dlx turbo@2.11.13 prune @ranked/api --docker

# 2. Install from the pruned lockfile, then bundle the API.
FROM base AS build
COPY --from=prune /repo/out/json/ .
RUN pnpm install --frozen-lockfile
COPY --from=prune /repo/out/full/ .
RUN pnpm --filter @ranked/api build

# 3. Runtime: the self-contained bundle and the SQL migrations. No node_modules.
FROM node:24-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/apps/api/drizzle ./drizzle
USER node
EXPOSE 8787
CMD ["node", "--enable-source-maps", "dist/index.js"]
