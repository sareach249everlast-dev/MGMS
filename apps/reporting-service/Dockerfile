FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN corepack enable

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/reporting-service ./apps/reporting-service
RUN pnpm install --frozen-lockfile --filter @wgms/reporting-service...
RUN pnpm --filter @wgms/reporting-service build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/apps/reporting-service/dist ./apps/reporting-service/dist
COPY --from=build /app/apps/reporting-service/package.json ./apps/reporting-service/package.json
COPY --from=build /app/node_modules ./node_modules
WORKDIR /app/apps/reporting-service
EXPOSE 4008
CMD ["node", "dist/main.js"]
