import { PrismaClient } from '@prisma/client'
import { PrismaNeonHTTP } from '@prisma/adapter-neon'
import '@/lib/env'

/**
 * Runtime-adaptive Prisma client.
 *
 * - Cloudflare Workers (OpenNext): talks to Neon over stateless HTTP
 *   (`PrismaNeonHTTP`) — the only transport that works inside workerd.
 * - Node runtimes (Vercel, Docker, VPS, local dev): standard client with a
 *   direct DATABASE_URL.
 *
 * Worker detection uses the canonical `navigator.userAgent` check from
 * workerd, so the same code works unchanged everywhere else.
 */

const isWorkers =
  (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers") ||
  process.env.FORCE_PRISMA_DRIVER_ADAPTER === "1";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// Timeout widening for pooled PostgreSQL (Neon pgbouncer) + legacy local files:
// long transactions (night audit, oversale-guard drill) must not trip the
// default 5s socket timeout. Appending the param keeps the URL canonical.
function widenTimeout(url: string): string {
  const extra = url.startsWith("postgresql") ? "socket_timeout=30&pool_timeout=30" : "socket_timeout=30";
  return url.includes("?") ? `${url}&${extra}` : `${url}?${extra}`;
}

function createClient(): PrismaClient {
  const databaseUrl = process.env.DATABASE_URL ?? "file:./db/custom.db";

  if (isWorkers) {
    return new PrismaClient({
      log: ['error', 'warn'],
      adapter: new PrismaNeonHTTP(databaseUrl),
    });
  }

  return new PrismaClient({
    log: ['error', 'warn'],
    datasources: { db: { url: widenTimeout(databaseUrl) } },
  });
}

export const db =
  globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
