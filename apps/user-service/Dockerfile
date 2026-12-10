FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN corepack enable

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/user-service ./apps/user-service
RUN pnpm install --frozen-lockfile --filter @wgms/user-service...
RUN pnpm --filter @wgms/user-service build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/apps/user-service/dist ./apps/user-service/dist
COPY --from=build /app/apps/user-service/package.json ./apps/user-service/package.json
COPY --from=build /app/node_modules ./node_modules
WORKDIR /app/apps/user-service
EXPOSE 4002
CMD ["node", "dist/main.js"]
