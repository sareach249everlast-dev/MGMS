FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN corepack enable

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/notification-service ./apps/notification-service
RUN pnpm install --frozen-lockfile --filter @wgms/notification-service...
RUN pnpm --filter @wgms/notification-service build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/apps/notification-service/dist ./apps/notification-service/dist
COPY --from=build /app/apps/notification-service/package.json ./apps/notification-service/package.json
COPY --from=build /app/node_modules ./node_modules
WORKDIR /app/apps/notification-service
EXPOSE 4009
CMD ["node", "dist/main.js"]
