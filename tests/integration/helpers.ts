import { afterAll, beforeEach } from "vitest";
import { getPool } from "@/lib/db";

/** Runs as the owner of the tables, who sees everything. */
export async function sql<T extends object = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const { rows } = await getPool().query<T>(text, values);
  return rows;
}

export function startWithCleanDatabase() {
  beforeEach(async () => {
    await sql("truncate workspaces restart identity cascade");
  });
  afterAll(async () => {
    await getPool().end();
  });
}

/** Opening connections is slow. Without this, "simultaneous" requests would queue up behind it. */
export async function warmUpPool() {
  const { max } = getPool().options;
  await Promise.all(
    Array.from({ length: max }, () => sql("select pg_sleep(0.2)")),
  );
}

type Row = Record<string, unknown>;

/** A small area with entries and sales made by hand. Returns its id. */
export async function createArea(
  entries: Row[],
  sales: Row[] = [],
): Promise<number> {
  const [area] = await sql<{ id: number }>(
    "insert into workspaces (slug, seed) values (gen_random_uuid(), 7) returning id",
  );
  const { id } = area!;
  for (const [index, entry] of entries.entries()) {
    await insert("entries", {
      workspace_id: id,
      line: index + 1,
      fit_id: `f${index + 1}`,
      posted_on: "2026-11-10",
      cents: 10_000,
      memo: "PIX RECEBIDO MARIA SILVA",
      status: "review",
      reason: "name_unsure",
      ...entry,
    });
  }
  for (const [index, sale] of sales.entries()) {
    await insert("sales", {
      workspace_id: id,
      number: index + 1,
      sold_on: "2026-11-10",
      customer_id: index + 1,
      customer: "Maria Silva",
      method: "pix",
      cents: 10_000,
      ...sale,
    });
  }
  return id;
}

/** What a page that was just opened shows as the last event of the entry. */
export async function lastEvent(id: number, line = 1): Promise<number> {
  const [last] = await sql<{ id: number }>(
    `select coalesce(max(id), 0) as id from events
      where workspace_id = $1 and line = $2`,
    [id, line],
  );
  return last!.id;
}

async function insert(table: string, row: Row) {
  const names = Object.keys(row);
  const places = names.map((_, index) => `$${index + 1}`);
  await sql(
    `insert into ${table} (${names.join(", ")}) values (${places.join(", ")})`,
    Object.values(row),
  );
}
