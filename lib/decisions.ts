import type { PoolClient } from "pg";
import { type Context, inWorkspace } from "@/lib/db";
import { readMemo } from "@/lib/engine/memo";
import { netOf } from "@/lib/engine/reconcile";
import type { Entry, NotSale, Sale } from "@/lib/engine/types";
import { DomainError } from "@/lib/errors";
import { type Action, can, needsApproval } from "@/lib/permissions";
import { ENTRY_COLUMNS, SALE_COLUMNS } from "@/lib/queries";
import { buildSample } from "@/lib/sample/build";
import { readAnswers } from "@/lib/sample/score";

export type Choice =
  { line: number; sales: number[] } | { line: number; notSale: NotSale };

type Answer = { line: number; note: string };
type LockedEntry = Entry & { notSale: NotSale | null };

/** One payment can cover this many purchases of a customer. */
export const MAX_SALES = 3;
export const MAX_NOTE = 500;

/** The analyst says what an entry is. Some decisions then wait for the manager. */
export async function decide(context: Context, choice: Choice): Promise<void> {
  await change(context, "decide", choice.line, async (client, entry) => {
    const notSale = "notSale" in choice ? choice.notSale : null;
    const sales =
      "sales" in choice ? await holdSales(client, entry, choice.sales) : [];
    const numbers = sales.map(({ number }) => number);
    const differenceCents = notSale ? 0 : entry.cents - netOf(sales);
    const waits = needsApproval(entry.cents, differenceCents, notSale);
    await client.query(
      `update entries
          set status = $2, not_sale = $3, difference_cents = $4,
              decided_by = 'analyst', is_right = $5
        where line = $1`,
      [
        entry.line,
        waits ? "waiting" : "settled",
        notSale,
        differenceCents,
        await isRight(client, entry, { sales: numbers, notSale }),
      ],
    );
    await client.query("update sales set paid_by = $1 where number = any($2)", [
      entry.line,
      numbers,
    ]);
    return { sales: numbers, notSale, differenceCents };
  });
}

/** Nothing on the screen settles it. The case goes to the end of the queue with what is known. */
export async function leaveNote(
  context: Context,
  { line, note }: Answer,
): Promise<void> {
  const text = readNote(note);
  await change(context, "note", line, async (client) => {
    await client.query(
      "update entries set note = $2, noted_at = now() where line = $1",
      [line, text],
    );
    return { note: text };
  });
}

export async function approve(
  context: Context,
  { line }: { line: number },
): Promise<void> {
  await change(context, "approve", line, async (client) => {
    await client.query(
      "update entries set status = 'settled', approved_by = 'manager' where line = $1",
      [line],
    );
    return {};
  });
}

/** Refuses a decision that was waiting. */
export async function sendBack(
  context: Context,
  { line, note }: Answer,
): Promise<void> {
  await putBack(context, "send_back", line, note);
}

/** Undoes what the system or a person had settled. */
export async function reopen(
  context: Context,
  { line, note }: Answer,
): Promise<void> {
  await putBack(context, "reopen", line, note);
}

async function putBack(
  context: Context,
  action: Action,
  line: number,
  note: string,
) {
  const text = readNote(note);
  await change(context, action, line, async (client, { notSale }) => {
    await client.query(
      "select from sales where paid_by = $1 order by number for update",
      [line],
    );
    const { rows } = await client.query<{ number: number }>(
      "update sales set paid_by = null where paid_by = $1 returning number",
      [line],
    );
    await client.query(
      `update entries
          set status = 'review', rule = null, not_sale = null,
              difference_cents = 0, decided_by = null, approved_by = null,
              is_right = null, note = $2, noted_at = null
        where line = $1`,
      [line, text],
    );
    return { note: text, sales: rows.map(({ number }) => number), notSale };
  });
}

/** What each action needs to find, and what it leaves in the history. */
const MOMENTS: Record<Action, { status: string; event: string }> = {
  decide: { status: "review", event: "decided" },
  note: { status: "review", event: "noted" },
  approve: { status: "waiting", event: "approved" },
  send_back: { status: "waiting", event: "sent_back" },
  reopen: { status: "settled", event: "reopened" },
};

/**
 * One change to one entry, with its line in the history. The entry is always
 * locked first and the sales later, by number, so two changes never deadlock.
 */
async function change(
  context: Context,
  action: Action,
  line: number,
  work: (client: PoolClient, entry: LockedEntry) => Promise<object>,
) {
  if (!can(context.actor, action)) throw new DomainError("forbidden");
  const { status, event } = MOMENTS[action];
  await inWorkspace(context, async (client) => {
    const { rows } = await client.query<LockedEntry>(
      `select ${ENTRY_COLUMNS}, not_sale as "notSale"
         from entries where line = $1 and status = $2 for update`,
      [line, status],
    );
    const [entry] = rows;
    if (!entry) {
      const known = await client.query("select from entries where line = $1", [
        line,
      ]);
      throw new DomainError(known.rowCount ? "already_decided" : "not_found");
    }
    const details = await work(client, entry);
    await client.query(
      `insert into events (workspace_id, actor, action, line, details)
       values ($1, $2, $3, $4, $5)`,
      [context.workspaceId, context.actor, event, line, details],
    );
  });
}

/** Locks the sales that a person chose, as long as they are open and make sense together. */
async function holdSales(
  client: PoolClient,
  entry: Entry,
  numbers: number[],
): Promise<Sale[]> {
  const isClear =
    numbers.length > 0 && new Set(numbers).size === numbers.length;
  if (!isClear || entry.cents < 0) throw new DomainError("invalid_request");

  const { rows: sales } = await client.query<Sale>(
    `select ${SALE_COLUMNS} from sales
      where number = any($1) and paid_by is null order by number for update`,
    [numbers],
  );
  if (sales.length < numbers.length) {
    const known = await client.query(
      "select from sales where number = any($1)",
      [numbers],
    );
    throw new DomainError(
      known.rowCount === numbers.length ? "sale_taken" : "invalid_request",
    );
  }
  const makesSense =
    readMemo(entry).kind === "card"
      ? await isWholeDeposit(client, sales)
      : isOneCustomer(sales);
  if (!makesSense) throw new DomainError("invalid_request");
  return sales;
}

function isOneCustomer(sales: Sale[]): boolean {
  return (
    sales.length <= MAX_SALES &&
    sales.every(
      ({ method, customerId }) =>
        method !== "card" && customerId === sales[0]!.customerId,
    )
  );
}

/** A processor deposits all the sales of the day together. */
async function isWholeDeposit(
  client: PoolClient,
  sales: Sale[],
): Promise<boolean> {
  const { acquirer, depositDate } = sales[0]!;
  const { rowCount } = await client.query(
    "select from sales where acquirer = $1 and deposit_on = $2 and paid_by is null",
    [acquirer, depositDate],
  );
  return (
    rowCount === sales.length &&
    sales.every(
      (sale) => sale.acquirer === acquirer && sale.depositDate === depositDate,
    )
  );
}

/** The answer key is not in the database. It is built again from the seed. */
async function isRight(
  client: PoolClient,
  { fitId }: Entry,
  outcome: { sales: number[]; notSale: NotSale | null },
): Promise<boolean> {
  const { rows } = await client.query<{ seed: number }>(
    "select seed from workspaces",
  );
  return readAnswers(buildSample(rows[0]!.seed))(fitId, outcome);
}

function readNote(note: string): string {
  const text = note.trim();
  if (!text || text.length > MAX_NOTE) throw new DomainError("invalid_request");
  return text;
}
