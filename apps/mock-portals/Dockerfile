# syntax=docker/dockerfile:1
FROM node:20-alpine AS base
RUN npm install -g pnpm@9 --silent

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-workspace.yaml ./
COPY apps/mock-portals/package.json ./apps/mock-portals/
COPY packages/health-graph/package.json ./packages/health-graph/
RUN pnpm install --frozen-lockfile --filter @healthguard/mock-portals...

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/mock-portals/node_modules ./apps/mock-portals/node_modules
COPY --from=deps /app/packages/health-graph/node_modules ./packages/health-graph/node_modules
COPY . .
RUN pnpm --filter @healthguard/health-graph build
RUN pnpm --filter @healthguard/mock-portals build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/apps/mock-portals/dist ./dist
COPY --from=builder /app/packages/health-graph/dist ./node_modules/@healthguard/health-graph/dist
COPY --from=builder /app/apps/mock-portals/node_modules ./node_modules
COPY apps/mock-portals/package.json ./

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://localhost:4000/health || exit 1

# Default: OAuth server. Override CMD in Cloud Run service for FHIR server.
CMD ["node", "dist/oauth/server.js"]
