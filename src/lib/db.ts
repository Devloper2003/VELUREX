import { PrismaClient } from '@prisma/client'
import { PrismaNeonHTXTx } from '@/lib/prisma-neon-http-tx'
import { neonConfig } from '@neondatabase/serverless'
import '@/lib/env'

// DEV-ONLY (no effect in production): point Neon's HTTP driver at a local
// /sql proxy so `wrangler dev` can run against a local PostgreSQL.
if (process.env.LOCAL_NEON_PROXY_URL) {
  neonConfig.fetchEndpoint = () => process.env.LOCAL_NEON_PROXY_URL as string
}

/**
 * Runtime-adaptive Prisma client.
 *
 * - Cloudflare Workers (OpenNext): talks to Neon over stateless HTTP
 *   (`PrismaNeonHTXTx`) — the only transport that works inside workerd.
 *   The wrapper adds sequential $transaction support over the stock
 *   `PrismaNeonHTTP` adapter (see src/lib/prisma-neon-http-tx.ts for why
 *   that is required — without it every write with `include`, every
 *   `updateMany` and every `$transaction` crashes the Worker).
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
      adapter: new PrismaNeonHTXTx(databaseUrl),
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
