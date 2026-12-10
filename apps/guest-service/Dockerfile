FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN corepack enable

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/guest-service ./apps/guest-service
RUN pnpm install --frozen-lockfile --filter @wgms/guest-service...
RUN pnpm --filter @wgms/guest-service build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/apps/guest-service/dist ./apps/guest-service/dist
COPY --from=build /app/apps/guest-service/package.json ./apps/guest-service/package.json
COPY --from=build /app/node_modules ./node_modules
WORKDIR /app/apps/guest-service
EXPOSE 4004
CMD ["node", "dist/main.js"]
