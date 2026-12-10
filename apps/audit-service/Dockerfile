FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN corepack enable

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/audit-service ./apps/audit-service
RUN pnpm install --frozen-lockfile --filter @wgms/audit-service...
RUN pnpm --filter @wgms/audit-service build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/apps/audit-service/dist ./apps/audit-service/dist
COPY --from=build /app/apps/audit-service/package.json ./apps/audit-service/package.json
COPY --from=build /app/node_modules ./node_modules
WORKDIR /app/apps/audit-service
EXPOSE 4011
CMD ["node", "dist/main.js"]
