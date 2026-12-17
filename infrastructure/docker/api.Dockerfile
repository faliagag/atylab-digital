# syntax=docker/dockerfile:1.7
# Imagen de la API NestJS de ATYLAB DIGITAL (multi-etapa, usuario no root).
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json turbo.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api
COPY prisma ./prisma
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --filter @atylab/api...
# prisma generate no se conecta; sólo exige que la variable exista durante la compilación.
RUN DATABASE_MIGRATION_URL=postgresql://build:build@localhost:5432/build \
    pnpm --filter "@atylab/api^..." build && DATABASE_MIGRATION_URL=postgresql://build:build@localhost:5432/build pnpm --filter @atylab/api build
RUN pnpm --filter @atylab/api deploy --prod --legacy /out \
 && cp -r apps/api/dist /out/dist

# Etapa usada por el servicio "migrate" (incluye Prisma CLI y migraciones).
FROM build AS migrate
WORKDIR /repo/apps/api
CMD ["sh", "-c", "npx prisma migrate deploy && npx tsx src/database/seed.ts"]

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production TZ=UTC
RUN apt-get update && apt-get install -y --no-install-recommends tini curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build --chown=node:node /out ./
# Directorio de archivos (volumen); el usuario node debe poder escribir en él.
RUN mkdir -p /data/files && chown node:node /data/files
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD curl -fsS http://localhost:4000/api/v1/health || exit 1
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/main.js"]
