import { setTimeout as sleep } from "node:timers/promises";
import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";
import type { Pool, PoolClient, QueryResultRow } from "pg";

// Days stay as the text "YYYY-MM-DD", and sums of cents become numbers. Both are exact.
pg.types.setTypeParser(pg.types.builtins.DATE, (day) => day);
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

/** Who is acting. "system" is the automatic reconciliation. */
export type Actor = "system" | "analyst" | "manager" | "auditor";

export type Context = { workspaceId: number; actor: Actor };

const MAX_ATTEMPTS = 3;

/** Deadlock and serialization failure: Postgres undid the work, so it can be repeated. */
const ABORTED_BY_CONTENTION = new Set(["40P01", "40001"]);

const CONNECTION_LOST = new Set([
  "57P01",
  "57P02",
  "57P03",
  "08003",
  "08006",
  "ECONNRESET",
  "EPIPE",
]);

/** The database drops every connection at once, and the pool takes a moment to notice. */
const RECOVERY_MS = 50;

// On globalThis so that hot reload in development keeps using the same pool.
const shared = globalThis as typeof globalThis & { conferePool?: Pool };

export function getPool(): Pool {
  shared.conferePool ??= createPool();
  return shared.conferePool;
}

function createPool(): Pool {
  const pool = new pg.Pool({
    connectionString: databaseUrl("DATABASE_URL"),
    max: 10,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
  });
  // The database sleeps when nobody uses it and drops idle connections.
  // The pool replaces them on its own, so there is nothing else to do here.
  pool.on("error", ignore);
  attachDatabasePool(pool);
  return pool;
}

/** Skips the connection pooler. Migrations need this. */
export function directConnectionString(): string {
  return databaseUrl("DATABASE_URL_UNPOOLED");
}

function databaseUrl(name: "DATABASE_URL" | "DATABASE_URL_UNPOOLED"): string {
  const url = process.env[name];
  if (!url) throw new Error(`${name} is not set`);
  // pg already treats "require" as full verification and warns that a future
  // version will not. Saying it outright keeps the check and the logs clean.
  return url.replace("sslmode=require", "sslmode=verify-full");
}

/**
 * Runs `work` in a transaction that only sees one area and can only do what the
 * actor may do. The database enforces both, because the connection gives up its
 * own rights until the end of the transaction.
 */
export function inWorkspace<T>(
  { workspaceId, actor }: Context,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return tx(async (client) => {
    await client.query(
      `select set_config('role', 'confere_app', true),
              set_config('app.workspace', $1, true),
              set_config('app.role', $2, true)`,
      [String(workspaceId), actor],
    );
    return work(client);
  });
}

/**
 * Runs one statement with full rights over every area. Only for opening,
 * finding and clearing areas. Tries once more if the connection dropped.
 */
export async function asOwner<T extends QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  try {
    return (await getPool().query<T>(text, values)).rows;
  } catch (error) {
    if (!isConnectionLost(error)) throw error;
    await sleep(RECOVERY_MS);
    return (await getPool().query<T>(text, values)).rows;
  }
}

/**
 * If Postgres aborts the transaction because of contention, or the connection
 * was already gone at the start, it runs again, up to three times.
 */
async function tx<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    const client = await getPool().connect();
    // Without a listener, a dropped connection would end the process.
    client.on("error", ignore);
    let started = false;
    let usable = true;
    try {
      await client.query("begin");
      started = true;
      const result = await work(client);
      await client.query("commit");
      return result;
    } catch (error) {
      usable = await rollback(client);
      const wasDead = !started && isConnectionLost(error);
      const repeatable = wasDead || ABORTED_BY_CONTENTION.has(codeOf(error));
      if (attempt === MAX_ATTEMPTS || !repeatable) throw error;
      if (wasDead) await sleep(RECOVERY_MS);
    } finally {
      if (usable) client.off("error", ignore);
      client.release(!usable);
    }
  }
}

async function rollback(client: PoolClient): Promise<boolean> {
  try {
    await client.query("rollback");
    return true;
  } catch {
    return false;
  }
}

function isConnectionLost(error: unknown): boolean {
  return (
    CONNECTION_LOST.has(codeOf(error)) ||
    (error instanceof Error &&
      error.message.startsWith("Connection terminated"))
  );
}

function codeOf(error: unknown): string {
  return String((error as { code?: unknown } | null)?.code ?? "");
}

function ignore() {}
