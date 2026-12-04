# ─────────────────────────────────────────────
# ZAVO-as - Production Dockerfile
# ─────────────────────────────────────────────

FROM node:22-bookworm-slim AS base

WORKDIR /app

# Prisma nécessite OpenSSL
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*


# ─────────────────────────────────────────────
# Dependencies
# ─────────────────────────────────────────────

FROM base AS deps

COPY package.json package-lock.json ./
COPY prisma ./prisma

RUN npm ci


# ─────────────────────────────────────────────
# Build
# ─────────────────────────────────────────────

FROM base AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

RUN npm run build


# ─────────────────────────────────────────────
# Production
# ─────────────────────────────────────────────

FROM base AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/prisma ./prisma
# Catalogue des formules : lu par les scripts d'exploitation (prisma/*.ts)
COPY --from=builder /app/src/lib/plans.ts ./src/lib/plans.ts
COPY --from=builder /app/next.config.ts ./next.config.ts

EXPOSE 3000

CMD ["npm", "start"]
