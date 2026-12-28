# ─────────────────────────────────────────────────────────────────────────────
# Velurex HMS — portable production image (works on any Docker host:
# VPS, Render, Railway, Fly.io, Google Cloud Run, AWS, Azure, …)
#
# Build : docker build -t velurex-hms .
# Run   : docker run -p 3000:3000 --env-file .env velurex-hms
#   (see docker-compose.yml for app + PostgreSQL with one command)
# ─────────────────────────────────────────────────────────────────────────────

# ── Dependencies (cached until the lockfile changes) ─────────────────────────
FROM oven/bun:1 AS deps
WORKDIR /app
COPY package.json bun.lock* ./
COPY prisma ./prisma
RUN bun install --frozen-lockfile

# ── Build ─────────────────────────────────────────────────────────────────────
FROM oven/bun:1 AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Schema push happens at deploy time (see entrypoint); build only needs generate
RUN bun run db:generate && bun run build

# ── Runtime ───────────────────────────────────────────────────────────────────
FROM node:20-slim AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/* \
  && groupadd -g 1001 nodejs && useradd -u 1001 -g nodejs -m nextjs

COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && chown -R nextjs:nodejs /app

USER nextjs
EXPOSE 3000
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server.js"]
