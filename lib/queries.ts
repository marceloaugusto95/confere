import type { PoolClient } from "pg";
import {
  type Candidate,
  findCandidates,
  type Found,
  searchSales,
} from "@/lib/engine/candidates";
import { readMemo } from "@/lib/engine/memo";
import { plain } from "@/lib/engine/names";
import type { Reason, Rule } from "@/lib/engine/reconcile";
import type { Entry, NotSale, Sale } from "@/lib/engine/types";
import type { Filters } from "@/lib/filters";
import { parseCents } from "@/lib/money";

export type Client = Pick<PoolClient, "query">;

/** The loose preset is measured and never applied. */
export type AppliedRule = Exclude<Rule, "amount">;

/** An entry of the statement and what became of it. */
export type EntryState = Entry & {
  status: "review" | "waiting" | "settled";
  /** Why the rules did not settle it. Empty after the manager reopens it. */
  reason: Reason | null;
  rule: AppliedRule | null;
  notSale: NotSale | null;
  /** The entry minus what its sales should bring in. */
  differenceCents: number;
  decidedBy: "system" | "analyst" | null;
  approvedBy: "manager" | null;
  note: string | null;
  /** Whether the answer key agrees. */
  isRight: boolean | null;
};

export type HistoryEvent = {
  id: number;
  at: Date;
  actor: "system" | "analyst" | "manager";
  action:
    "reconciled" | "decided" | "noted" | "approved" | "sent_back" | "reopened";
  line: number | null;
  details: {
    note?: string;
    sales?: number[];
    notSale?: NotSale | null;
    differenceCents?: number;
    /** Whether the decision needs the manager. */
    waits?: boolean;
    /** Whether the answer key agrees with it. */
    isRight?: boolean | null;
    settled?: number;
    doubts?: number;
  };
};

export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pages: number;
};

export const PAGE_SIZE = 50;

/** These lists read a row as an `Entry`, as an `EntryState` and as a `Sale`. */
export const ENTRY_COLUMNS = `line, fit_id as "fitId", posted_on as date, cents, memo`;
const STATE_COLUMNS = `${ENTRY_COLUMNS}, status, reason, rule, not_sale as "notSale",
  difference_cents as "differenceCents", decided_by as "decidedBy",
  approved_by as "approvedBy", note, is_right as "isRight"`;
export const SALE_COLUMNS = `number, sold_on as date, customer_id as "customerId", customer,
  method, cents, fee_cents as "feeCents", due_on as "dueDate", acquirer, deposit_on as "depositDate"`;

const EVENT_COLUMNS = "id, at, actor, action, line, details";

/**
 * The statement explained from the other side: from the sales and the decisions.
 * If a cent went missing on the way, the total would not match the statement.
 */
export type Proof = {
  sales: number;
  cardFees: number;
  /** Fines and interest of boletos paid late. */
  charges: number;
  /** What a person accepted that did not match. */
  differences: number;
  notSales: number;
  /** Still waiting for a person. */
  doubts: number;
  total: number;
  statement: number;
};

export async function getProof(client: Client): Promise<Proof> {
  const { rows } = await client.query<Omit<Proof, "total">>(
    `select *
       from (
         select coalesce(sum(s.cents), 0) as sales,
                coalesce(-sum(s.fee_cents), 0) as "cardFees"
           from sales s
           join entries e on (e.workspace_id, e.line) = (s.workspace_id, s.paid_by)
          where e.status = 'settled'
       ) as paid,
       (
         select coalesce(sum(difference_cents) filter (where settled and rule = 'late'), 0) as charges,
                coalesce(sum(difference_cents) filter (where settled and rule is distinct from 'late'), 0) as differences,
                coalesce(sum(cents) filter (where settled and not_sale is not null), 0) as "notSales",
                coalesce(sum(cents) filter (where not settled), 0) as doubts,
                coalesce(sum(cents), 0) as statement
           from (select *, status = 'settled' as settled from entries) as entries
       ) as explained`,
  );
  const { statement, ...parts } = rows[0]!;
  const total = Object.values(parts).reduce((sum, cents) => sum + cents, 0);
  return { ...parts, total, statement };
}

export type Overview = {
  proof: Proof;
  system: { settled: number; wrong: number };
  people: { settled: number; wrong: number };
  review: number;
  waiting: number;
  /** The sales that nobody paid, as far as is known. */
  open: { count: number; cents: number };
};

export async function getOverview(client: Client): Promise<Overview> {
  const proof = await getProof(client);
  const { rows: groups } = await client.query<{
    status: EntryState["status"];
    decidedBy: EntryState["decidedBy"];
    count: number;
    wrong: number;
  }>(
    `select status, decided_by as "decidedBy", count(*),
            count(*) filter (where not is_right) as wrong
       from entries group by status, decided_by`,
  );
  const settledBy = (wanted: EntryState["decidedBy"]) => {
    const group = groups.find(
      ({ status, decidedBy }) => status === "settled" && decidedBy === wanted,
    );
    return { settled: group?.count ?? 0, wrong: group?.wrong ?? 0 };
  };
  const inStatus = (wanted: EntryState["status"]) =>
    groups.find(({ status }) => status === wanted)?.count ?? 0;

  const { rows: open } = await client.query<Overview["open"]>(
    `select count(*), coalesce(sum(cents), 0) as cents
       from sales where paid_by is null`,
  );
  return {
    proof,
    system: settledBy("system"),
    people: settledBy("analyst"),
    review: inStatus("review"),
    waiting: inStatus("waiting"),
    open: open[0]!,
  };
}

/** What waits for each person. */
export type Counts = { review: number; waiting: number };

export async function getCounts(client: Client): Promise<Counts> {
  const { rows } = await client.query<Counts>(
    `select count(*) filter (where status = 'review') as review,
            count(*) filter (where status = 'waiting') as waiting
       from entries`,
  );
  return rows[0]!;
}

export type QueueReason = NonNullable<Filters["reason"]>;

export type Queue = {
  cases: EntryState[];
  counts: Partial<Record<QueueReason, number>>;
  total: number;
};

/** The cases that wait for the analyst. The ones with a note go to the end. */
export async function getQueue(
  client: Client,
  wanted: QueueReason | null,
): Promise<Queue> {
  const { rows } = await client.query<EntryState>(
    `select ${STATE_COLUMNS} from entries
      where status = 'review' order by noted_at nulls first, line`,
  );
  const groups = Map.groupBy(rows, queueReasonOf);
  return {
    cases: wanted ? (groups.get(wanted) ?? []) : rows,
    counts: Object.fromEntries(
      [...groups].map(([reason, cases]) => [reason, cases.length]),
    ),
    total: rows.length,
  };
}

export function queueReasonOf({ reason }: EntryState): QueueReason {
  return reason ?? "reopened";
}

export type Case = {
  entry: EntryState;
  /** What could explain it, from the best evidence to the worst. */
  candidates: Candidate[];
  /** The answer to a search, or empty when nothing was searched. */
  found: Found | null;
  /** The entries that may have paid the same sale before. */
  twins: EntryState[];
};

export async function getCase(
  client: Client,
  line: number,
  search: string,
): Promise<Case | null> {
  const { rows } = await client.query<EntryState>(
    `select ${STATE_COLUMNS} from entries
      where line = $1 and status = 'review'`,
    [line],
  );
  const [entry] = rows;
  if (!entry) return null;

  const { rows: open } = await client.query<Sale>(
    `select ${SALE_COLUMNS} from sales where paid_by is null order by number`,
  );
  const memo = readMemo(entry);
  const { rows: twins } = await client.query<EntryState>(
    `select ${STATE_COLUMNS} from entries
      where line <> $1 and status <> 'review' and not_sale is null
        and ((memo = $2 and cents = $3)
             or line = (select paid_by from sales where number = $4))
      order by line`,
    [
      line,
      entry.memo,
      entry.cents,
      "reference" in memo ? memo.reference : null,
    ],
  );
  return {
    entry,
    candidates: findCandidates(entry, open),
    found: search ? searchSales(entry, search, open) : null,
    twins,
  };
}

export type Decision = EntryState & {
  sales: Sale[];
  /** Tells whether anything happened to the entry after it was read. 0 is nothing yet. */
  lastEvent: number;
};

/** The decisions that wait for the manager. */
export async function listApprovals(client: Client): Promise<Decision[]> {
  const { rows: entries } = await client.query<Omit<Decision, "sales">>(
    `select ${STATE_COLUMNS},
            (select coalesce(max(id), 0) from events where events.line = entries.line) as "lastEvent"
       from entries where status = 'waiting' order by line`,
  );
  const { rows: sales } = await client.query<Sale & { paidBy: number }>(
    `select ${SALE_COLUMNS}, paid_by as "paidBy" from sales
      where paid_by = any($1) order by number`,
    [entries.map(({ line }) => line)],
  );
  const byEntry = Map.groupBy(sales, ({ paidBy }) => paidBy);
  return entries.map((entry) => ({
    ...entry,
    sales: byEntry.get(entry.line) ?? [],
  }));
}

/** The whole statement, in its own order. */
export async function listEntries(
  client: Client,
  { q, show, page }: Pick<Filters, "q" | "show" | "page">,
): Promise<Page<EntryState>> {
  return paginate(client, page, {
    select: STATE_COLUMNS,
    from: `entries
      where ($1 = '' or position($1 in memo) > 0
             or cents = $2::bigint or cents = -abs($2::bigint))
        and ($3::text is null or status = $3 or rule = $3
             or ($3 = 'people' and decided_by = 'analyst')
             or ($3 = 'wrong' and not is_right))`,
    order: "line",
    values: [plain(q), parseCents(q), show],
  });
}

export type EntryStory = Decision & { events: HistoryEvent[] };

export async function getEntry(
  client: Client,
  line: number,
): Promise<EntryStory | null> {
  const { rows } = await client.query<EntryState>(
    `select ${STATE_COLUMNS} from entries where line = $1`,
    [line],
  );
  const [entry] = rows;
  if (!entry) return null;
  const { rows: sales } = await client.query<Sale>(
    `select ${SALE_COLUMNS} from sales where paid_by = $1 order by number`,
    [line],
  );
  const { rows: events } = await client.query<HistoryEvent>(
    `select ${EVENT_COLUMNS} from events where line = $1 order by id desc`,
    [line],
  );
  return { ...entry, sales, events, lastEvent: events[0]?.id ?? 0 };
}

/** What somebody did to an entry. It stays true whatever happens to the entry later. */
export type Change = HistoryEvent & { line: number };

export async function getChange(
  client: Client,
  id: number | null,
): Promise<Change | null> {
  if (id === null) return null;
  const { rows } = await client.query<Change>(
    `select ${EVENT_COLUMNS} from events where id = $1 and line is not null`,
    [id],
  );
  return rows[0] ?? null;
}

/** An event and the entry that it is about. */
export type HistoryLine = HistoryEvent & {
  cents: number | null;
  memo: string | null;
};

export async function listEvents(
  client: Client,
  page: number,
): Promise<Page<HistoryLine>> {
  return paginate(client, page, {
    select: `${EVENT_COLUMNS}, cents, memo`,
    from: "events left join entries using (workspace_id, line)",
    order: "id desc",
    values: [],
  });
}

export async function exportEntries(client: Client): Promise<EntryState[]> {
  const { rows } = await client.query<EntryState>(
    `select ${STATE_COLUMNS} from entries order by line`,
  );
  return rows;
}

export async function exportSales(
  client: Client,
): Promise<(Sale & { paidBy: number | null })[]> {
  const { rows } = await client.query<Sale & { paidBy: number | null }>(
    `select ${SALE_COLUMNS}, paid_by as "paidBy" from sales order by number`,
  );
  return rows;
}

/** A page that is past the end becomes the last one. */
async function paginate<T extends object>(
  client: Client,
  wanted: number,
  query: { select: string; from: string; order: string; values: unknown[] },
): Promise<Page<T>> {
  const { select, from, order, values } = query;
  const { rows } = await client.query<{ total: number }>(
    `select count(*) as total from ${from}`,
    values,
  );
  const { total } = rows[0]!;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(wanted, pages);
  const { rows: items } = await client.query<T>(
    `select ${select} from ${from} order by ${order}
      limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`,
    values,
  );
  return { items, total, page, pages };
}
