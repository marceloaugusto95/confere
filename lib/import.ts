import type { PoolClient } from "pg";
import { inWorkspace } from "@/lib/db";
import {
  type Preset,
  reconcile,
  type Reconciliation,
} from "@/lib/engine/reconcile";
import type { Entry, Sale } from "@/lib/engine/types";
import { DomainError } from "@/lib/errors";
import { parseOfx } from "@/lib/ofx";
import { buildSample } from "@/lib/sample/build";
import { score } from "@/lib/sample/score";
import type { Workspace } from "@/lib/workspaces";

/** What the automatic reconciliation did, and how long each step took. */
export type Report = {
  statement: { entries: number; cents: number; bytes: number };
  sales: { count: number; cents: number };
  ms: { read: number; match: number; write: number };
  presets: Record<Preset, PresetResult>;
};

export type PresetResult = {
  settled: number;
  doubts: number;
  wrong: number;
  wrongCents: number;
};

/** Reads the statement, matches it and stores everything, once for each area. */
export async function reconcileWorkspace({
  id,
  seed,
}: Pick<Workspace, "id" | "seed">): Promise<Report> {
  return inWorkspace({ workspaceId: id, actor: "system" }, async (client) => {
    // A second click waits here, and then finds the report of the first.
    const { rows } = await client.query<{ report: Report | null }>(
      "select report from workspaces for update",
    );
    const [area] = rows;
    if (!area) throw new DomainError("not_found");
    if (area.report) return area.report;

    const sample = buildSample(seed);
    const clock = startClock();
    const entries = parseOfx(sample.statement);
    const read = clock();
    const result = reconcile(entries, sample.sales);
    const match = clock();

    const judge = (preset: Preset) =>
      score(
        preset === "balanced"
          ? result
          : reconcile(entries, sample.sales, preset),
        entries,
        sample,
      );
    const { wrong, ...balanced } = judge("balanced");

    clock();
    await storeEntries(client, id, entries, result, new Set(wrong));
    await storeSales(client, id, sample.sales, result);
    const { settled, doubts } = balanced;
    await client.query(
      `insert into events (workspace_id, actor, action, details)
       values ($1, 'system', 'reconciled', $2)`,
      [id, { settled, doubts }],
    );
    const write = clock();

    const report: Report = {
      statement: {
        entries: entries.length,
        cents: sum(entries),
        bytes: sample.statement.length,
      },
      sales: { count: sample.sales.length, cents: sum(sample.sales) },
      ms: { read, match, write },
      presets: {
        strict: count(judge("strict")),
        balanced: count({ ...balanced, wrong }),
        loose: count(judge("loose")),
      },
    };
    await client.query("update workspaces set report = $1", [report]);
    return report;
  });
}

async function storeEntries(
  client: PoolClient,
  workspaceId: number,
  entries: Entry[],
  { settled, doubts }: Reconciliation,
  wrong: Set<number>,
) {
  const outcomes = new Map<number, object>();
  for (const { line, rule, notSale, differenceCents } of settled) {
    outcomes.set(line, {
      status: "settled",
      rule,
      not_sale: notSale,
      difference_cents: differenceCents,
      decided_by: "system",
      is_right: !wrong.has(line),
    });
  }
  for (const { line, reason } of doubts) {
    outcomes.set(line, { status: "review", reason, difference_cents: 0 });
  }
  const rows = entries.map(({ line, fitId, date, cents, memo }) => ({
    line,
    fit_id: fitId,
    posted_on: date,
    cents,
    memo,
    ...outcomes.get(line),
  }));
  await insertRows(client, workspaceId, "entries", rows, {
    line: "integer",
    fit_id: "text",
    posted_on: "date",
    cents: "integer",
    memo: "text",
    status: "text",
    reason: "text",
    rule: "text",
    not_sale: "text",
    difference_cents: "integer",
    decided_by: "text",
    is_right: "boolean",
  });
}

async function storeSales(
  client: PoolClient,
  workspaceId: number,
  sales: Sale[],
  { settled }: Reconciliation,
) {
  const paidBy = new Map(
    settled.flatMap(({ line, sales: paid }) =>
      paid.map(({ number }) => [number, line]),
    ),
  );
  const rows = sales.map((sale) => ({
    number: sale.number,
    sold_on: sale.date,
    customer_id: sale.customerId,
    customer: sale.customer,
    method: sale.method,
    cents: sale.cents,
    fee_cents: sale.feeCents,
    due_on: sale.dueDate,
    acquirer: sale.acquirer,
    deposit_on: sale.depositDate,
    paid_by: paidBy.get(sale.number),
  }));
  await insertRows(client, workspaceId, "sales", rows, {
    number: "integer",
    sold_on: "date",
    customer_id: "integer",
    customer: "text",
    method: "text",
    cents: "integer",
    fee_cents: "integer",
    due_on: "date",
    acquirer: "text",
    deposit_on: "date",
    paid_by: "integer",
  });
}

/** Thousands of rows in a single statement. The names come from this file, never from a visitor. */
async function insertRows(
  client: PoolClient,
  workspaceId: number,
  table: "entries" | "sales",
  rows: object[],
  columns: Record<string, string>,
) {
  const names = Object.keys(columns).join(", ");
  const types = Object.entries(columns).map(
    ([name, type]) => `${name} ${type}`,
  );
  await client.query(
    `insert into ${table} (workspace_id, ${names})
     select $1, ${names} from json_to_recordset($2) as rows (${types.join(", ")})`,
    [workspaceId, JSON.stringify(rows)],
  );
}

function count({
  wrong,
  ...rest
}: Omit<PresetResult, "wrong"> & { wrong: number[] }): PresetResult {
  return { ...rest, wrong: wrong.length };
}

function sum(items: readonly { cents: number }[]): number {
  return items.reduce((total, { cents }) => total + cents, 0);
}

/** Each call returns the whole milliseconds since the last one. */
function startClock(): () => number {
  let last = performance.now();
  return () => {
    const now = performance.now();
    const elapsed = Math.round(now - last);
    last = now;
    return elapsed;
  };
}
