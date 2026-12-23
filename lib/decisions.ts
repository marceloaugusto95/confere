import type { PoolClient } from "pg";
import { type Context, inWorkspace } from "@/lib/db";
import { readMemo } from "@/lib/engine/memo";
import { netOf } from "@/lib/engine/reconcile";
import type { Entry, NotSale, Sale } from "@/lib/engine/types";
import { DomainError } from "@/lib/errors";
import { type Action, can, needsApproval } from "@/lib/permissions";
import {
  ENTRY_COLUMNS,
  type EntryState,
  type HistoryEvent,
  SALE_COLUMNS,
} from "@/lib/queries";
import { buildSample } from "@/lib/sample/build";
import { readAnswers } from "@/lib/sample/score";

export type Choice =
  { line: number; sales: number[] } | { line: number; notSale: NotSale };

/**
 * The manager answers what was on the page. `seen` is the last event of the entry
 * there, or 0, so nobody signs a decision that took the place of another one.
 */
type Answer = { line: number; seen: number };
type LockedEntry = Entry & Pick<EntryState, "notSale" | "isRight">;

/** One payment can cover this many purchases of a customer. */
const MAX_SALES = 3;
export const MAX_NOTE = 500;

/*
 * Each change returns its line in the history, which is what the page then tells.
 */

/** The analyst says what an entry is. Some decisions then wait for the manager. */
export function decide(context: Context, choice: Choice): Promise<number> {
  return change(context, "decide", choice, async (client, entry) => {
    const notSale = "notSale" in choice ? choice.notSale : null;
    const sales =
      "sales" in choice ? await holdSales(client, entry, choice.sales) : [];
    const numbers = sales.map(({ number }) => number);
    const differenceCents = notSale ? 0 : entry.cents - netOf(sales);
    const waits = needsApproval(entry.cents, differenceCents, notSale);
    const agrees = await isRight(client, entry, { sales: numbers, notSale });
    await client.query("update sales set paid_by = $1 where number = any($2)", [
      entry.line,
      numbers,
    ]);
    // The database adds up the sales itself, and refuses to settle what has to wait.
    await client.query(
      `update entries
          set status = $2, not_sale = $3, decided_by = 'analyst', is_right = $4
        where line = $1`,
      [entry.line, waits ? "waiting" : "settled", notSale, agrees],
    );
    return {
      sales: numbers,
      notSale,
      differenceCents,
      waits,
      isRight: agrees,
    };
  });
}

/** Nothing on the screen settles it. The case goes to the end of the queue with what is known. */
export async function leaveNote(
  context: Context,
  { line, note }: { line: number; note: string },
): Promise<number> {
  const text = readNote(note);
  return change(context, "note", { line }, async (client) => {
    await client.query(
      "update entries set note = $2, noted_at = now() where line = $1",
      [line, text],
    );
    return { note: text };
  });
}

export function approve(context: Context, answer: Answer): Promise<number> {
  return change(context, "approve", answer, async (client, entry) => {
    await client.query(
      "update entries set status = 'settled', approved_by = 'manager' where line = $1",
      [entry.line],
    );
    return { isRight: entry.isRight };
  });
}

/** Refuses a decision that was waiting. */
export function sendBack(
  context: Context,
  answer: Answer & { note: string },
): Promise<number> {
  return putBack(context, "send_back", answer);
}

/** Undoes what the system or a person had settled. */
export function reopen(
  context: Context,
  answer: Answer & { note: string },
): Promise<number> {
  return putBack(context, "reopen", answer);
}

async function putBack(
  context: Context,
  action: Action,
  { note, ...answer }: Answer & { note: string },
): Promise<number> {
  const text = readNote(note);
  return change(context, action, answer, async (client, { line, notSale }) => {
    // The sales are only free once the entry is back in the queue.
    await client.query(
      `update entries
          set status = 'review', rule = null, not_sale = null,
              decided_by = null, approved_by = null, is_right = null,
              note = $2, noted_at = null
        where line = $1`,
      [line, text],
    );
    await client.query(
      "select from sales where paid_by = $1 order by number for update",
      [line],
    );
    const { rows } = await client.query<{ number: number }>(
      "update sales set paid_by = null where paid_by = $1 returning number",
      [line],
    );
    return { note: text, sales: rows.map(({ number }) => number), notSale };
  });
}

/** What each action needs to find, and what it leaves in the history. */
const MOMENTS: Record<
  Action,
  { status: EntryState["status"]; event: HistoryEvent["action"] }
> = {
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
  { line, seen }: { line: number; seen?: number },
  work: (
    client: PoolClient,
    entry: LockedEntry,
  ) => Promise<HistoryEvent["details"]>,
): Promise<number> {
  if (!can(context.actor, action)) throw new DomainError("forbidden");
  const { status, event } = MOMENTS[action];
  return inWorkspace(context, async (client) => {
    const { rows } = await client.query<LockedEntry>(
      `select ${ENTRY_COLUMNS}, not_sale as "notSale", is_right as "isRight"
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
    if (seen !== undefined && seen !== (await lastEventOf(client, line))) {
      throw new DomainError("already_decided");
    }
    const details = await work(client, entry);
    const { rows: written } = await client.query<{ id: number }>(
      `insert into events (workspace_id, actor, action, line, details)
       values ($1, $2, $3, $4, $5) returning id`,
      [context.workspaceId, context.actor, event, line, details],
    );
    return written[0]!.id;
  });
}

/** Every change locks the entry first, so this one cannot be outdated. */
async function lastEventOf(client: PoolClient, line: number): Promise<number> {
  const { rows } = await client.query<{ id: number }>(
    "select coalesce(max(id), 0) as id from events where line = $1",
    [line],
  );
  return rows[0]!.id;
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
  const memo = readMemo(entry);
  const makesSense =
    memo.kind === "card"
      ? await isWholeDeposit(client, sales, memo.acquirer, entry.date)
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
  acquirer: string,
  date: string,
): Promise<boolean> {
  const { rows } = await client.query<{ number: number }>(
    `select number from sales
      where acquirer = $1 and deposit_on = $2 and paid_by is null order by number`,
    [acquirer, date],
  );
  return (
    rows.map(({ number }) => number).join() ===
    sales.map(({ number }) => number).join()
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
