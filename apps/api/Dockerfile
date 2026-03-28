# syntax=docker/dockerfile:1
FROM node:20-alpine AS base
RUN npm install -g pnpm@9 --silent

# Install dependencies only
FROM base AS deps
WORKDIR /app
COPY package.json pnpm-workspace.yaml ./
# Copy all package.json files for workspace resolution
COPY apps/api/package.json ./apps/api/
COPY packages/health-graph/package.json ./packages/health-graph/
COPY packages/token-vault-client/package.json ./packages/token-vault-client/
RUN pnpm install --frozen-lockfile --filter @healthguard/api...

# Build all packages
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /app/packages/health-graph/node_modules ./packages/health-graph/node_modules
COPY --from=deps /app/packages/token-vault-client/node_modules ./packages/token-vault-client/node_modules
COPY . .
RUN pnpm --filter @healthguard/health-graph build
RUN pnpm --filter @healthguard/token-vault-client build
RUN pnpm --filter @healthguard/api build

# Production image
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

# Copy built artifacts
COPY --from=builder /app/apps/api/dist ./dist
COPY --from=builder /app/packages/health-graph/dist ./node_modules/@healthguard/health-graph/dist
COPY --from=builder /app/packages/token-vault-client/dist ./node_modules/@healthguard/token-vault-client/dist
COPY --from=builder /app/apps/api/node_modules ./node_modules
COPY apps/api/package.json ./

EXPOSE 3001
ENV PORT=3001

# Health check for Cloud Run
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://localhost:3001/health || exit 1

CMD ["node", "dist/index.js"]
