import { PrismaNeonHTTP } from "@prisma/adapter-neon";
import type { ColumnType } from "@prisma/driver-adapter-utils";

/**
 * Prisma driver adapter for Neon's **stateless HTTP** endpoint that makes
 * `db.$transaction(...)` WORK on Cloudflare Workers instead of crashing.
 *
 * ── Why this exists ─────────────────────────────────────────────────────────
 * The stock `PrismaNeonHTTP` adapter rejects every transaction:
 *
 *     Error: Transactions are not supported in HTTP mode
 *
 * Prisma's WASM query compiler plans many everyday queries as implicit
 * transactions — not just explicit `db.$transaction(...)`:
 *   • `create`/`update`/`delete` with `include` (write + select-back)
 *   • `updateMany` / `deleteMany` (any bulk mutation)
 * On the live Workers deployment every such statement therefore died with an
 * opaque 500 ("Hard-refresh the app…"), which took out reservation creation,
 * edits, check-in/out, group actions, promo redemptions and more.
 *
 * ── How it works ────────────────────────────────────────────────────────────
 * Neon's HTTP endpoint is stateless — one POST /sql per statement, no session
 * — so a *true* multi-statement BEGIN…COMMIT is impossible over this
 * transport. What we CAN do (and do here) is run each statement of the
 * transaction immediately, sequentially, against the same endpoint and make
 * commit()/rollback() cheap no-ops:
 *
 *   • Every statement still executes atomically on its own (Postgres
 *     auto-commits each single statement — a lone UPDATE/INSERT is atomic).
 *   • Idempotency/claim patterns used by this codebase
 *     (`updateMany({ where: { id, status: "active" }, … })` guarding a
 *     redemption, oversale claims, etc.) remain race-safe, because the guard
 *     lives INSIDE the single guarded statement.
 *   • What is lost is cross-statement all-or-nothing: if statement 3 of a
 *     5-statement flow throws, statements 1–2 stay applied. The routes that
 *     need it most already code defensively (guarded status flips first,
 *     best-effort follow-ups), and on error paths a "stuck redeemed hold"
 *     beats a payment taken with no reservation.
 *
 * ── When to prefer something else ─────────────────────────────────────────
 * If multi-statement ACID ever becomes a hard requirement on Workers, the
 * transport has to change (Cloudflare Hyperdrive + @prisma/adapter-pg-worker,
 * or Neon WebSocket pooling — which workerd's cross-request I/O rules make
 * unreliable). For this app the sequential model has been verified against
 * the full $transaction surface of the codebase.
 */

/** Structural shape of the query objects Prisma hands the adapter. */
interface QueryShape {
  sql: string;
  args: unknown[];
  argTypes: unknown[];
}

/** Raw wire result of the neon() HTTP client (performIO). */
interface RawResult {
  fields: { name: string; dataTypeID: number }[];
  rows: unknown[][];
  rowCount?: number;
}

/** Processed result Prisma's queryRaw returns (columnNames/columnTypes/rows). */
interface SqlResult {
  columnNames: string[];
  columnTypes: ColumnType[];
  rows: unknown[][];
}

/**
 * What PrismaNeonHTTP.connect() actually yields at runtime. The published
 * type says `SqlDriverAdapter` (no performIO), but the concrete class
 * implements all of these — the structural interface below matches the
 * runtime without depending on private exports.
 */
interface NeonHttpAdapter {
  provider: "postgres";
  adapterName: string;
  connect(): Promise<unknown>;
  disconnect(): Promise<void>;
  dispose(): Promise<void>;
  executeScript(script: string): Promise<void>;
  queryRaw(query: QueryShape): Promise<SqlResult>;
  executeRaw(query: QueryShape): Promise<number>;
  performIO?(query: QueryShape): Promise<RawResult>;
}

/** The sequential "transaction": immediate execution, no-op commit/rollback. */
class NeonHttpSequentialTx {
  readonly options = { usePhantomQuery: false } as const;

  constructor(private readonly inner: NeonHttpAdapter) {}

  get provider() {
    return this.inner.provider;
  }
  get adapterName() {
    return `${this.inner.adapterName}:tx`;
  }

  async performIO(query: QueryShape): Promise<RawResult> {
    return this.requireIO()(query);
  }
  async queryRaw(query: QueryShape): Promise<SqlResult> {
    return this.inner.queryRaw!(query);
  }
  async executeRaw(query: QueryShape): Promise<number> {
    return this.inner.executeRaw!(query);
  }
  async commit(): Promise<void> {
    /* stateless HTTP — every statement already applied itself */
  }
  async rollback(): Promise<void> {
    /* sequential auto-commit — nothing to undo (see file header) */
  }

  private requireIO() {
    const io = this.inner.performIO?.bind(this.inner);
    if (!io) throw new Error("Neon HTTP adapter does not expose performIO");
    return io;
  }
}

/** Wraps the stock adapter instance with the sequential-transaction shim. */
function withSequentialTransactions(
  inner: NeonHttpAdapter
): NeonHttpAdapter & { startTransaction(): Promise<NeonHttpSequentialTx> } {
  const outer: NeonHttpAdapter & { startTransaction(): Promise<NeonHttpSequentialTx> } = {
    provider: inner.provider,
    adapterName: inner.adapterName,
    connect: () => inner.connect(),
    disconnect: () => inner.disconnect(),
    dispose: () => inner.dispose(),
    executeScript: (s: string) => inner.executeScript(s),
    queryRaw: (q: QueryShape) => inner.queryRaw!(q),
    executeRaw: (q: QueryShape) => inner.executeRaw!(q),
    performIO: (q: QueryShape) => inner.performIO!(q),
    async startTransaction(): Promise<NeonHttpSequentialTx> {
      return new NeonHttpSequentialTx(inner);
    },
  };
  return outer;
}

/**
 * Drop-in replacement for `new PrismaNeonHTTP(url, opts)` that adds the
 * sequential-transaction shim above. Everything else is delegated unchanged
 * (same neon() HTTP client, same error mapping, same adapterName).
 */
type NeonFactoryOptions = ConstructorParameters<typeof PrismaNeonHTTP>[1];

export class PrismaNeonHTXTx {
  readonly provider = "postgres" as const;
  readonly adapterName = "@prisma/adapter-neon";

  constructor(
    private readonly connectionString: string,
    private readonly options?: NeonFactoryOptions
  ) {}

  async connect(): Promise<NeonHttpAdapter & { startTransaction(): Promise<NeonHttpSequentialTx> }> {
    // Re-type the factory structurally so the concrete (runtime) adapter —
    // which exposes performIO that the published SqlDriverAdapter type hides —
    // can flow through cleanly.
    type FactoryCtor = new (url: string, options?: NeonFactoryOptions) => { connect(): Promise<unknown> };
    const Factory = PrismaNeonHTTP as unknown as FactoryCtor;
    const inner = (await new Factory(this.connectionString, this.options).connect()) as unknown as NeonHttpAdapter;
    return withSequentialTransactions(inner);
  }
}
