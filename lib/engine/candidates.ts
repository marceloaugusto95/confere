import { daysBetween } from "@/lib/dates";
import { type Memo, readMemo } from "@/lib/engine/memo";
import {
  compareNames,
  type NameMatch,
  nameWords,
  plain,
} from "@/lib/engine/names";
import { netOf, setsThatAddUpTo } from "@/lib/engine/reconcile";
import type { Entry, Sale } from "@/lib/engine/types";
import { parseCents } from "@/lib/money";

/** What a person may choose for an entry, with the evidence for and against it. */
export type Candidate = {
  sales: Sale[];
  /** The entry minus what the sales should bring in. */
  differenceCents: number;
  /** From the last of the sales to the entry. Cards have their own calendar. */
  days: number | null;
  /** Empty when the statement does not say who paid. */
  name: NameMatch | null;
};

/** What a search finds. Only the closest sales are worth reading. */
export type Found = { total: number; closest: Candidate[] };

const MAX_CANDIDATES = 5;
const MAX_FOUND = 10;
/** A person can look further back than the rules do. */
const DAYS_BACK = 7;
/** With only the first name to go by, the amount has to be close. */
const CLOSE = 0.1;

const isExact = ({ differenceCents }: Candidate) => differenceCents === 0;

/** From the best evidence to the worst. What fits none of these is not worth showing. */
const EVIDENCE: ((candidate: Candidate, entry: Entry) => boolean)[] = [
  (one) => isExact(one) && one.name === "same" && one.sales.length === 1,
  (one) => isExact(one) && one.name === "weak" && one.sales.length === 1,
  (one) => isExact(one) && one.name !== "other",
  (one) => one.name === "same",
  (one) => isExact(one) && one.sales[0]!.method === "pix",
  (one, { cents }) =>
    one.name === "weak" && Math.abs(one.differenceCents) <= cents * CLOSE,
];

/** The open sales that could explain an entry that the rules did not settle. */
export function findCandidates(
  entry: Entry,
  open: readonly Sale[],
): Candidate[] {
  const memo = readMemo(entry);
  if (memo.kind === "card") {
    const deposit = open.filter(
      ({ acquirer, depositDate }) =>
        acquirer === memo.acquirer && depositDate === entry.date,
    );
    return deposit.length > 0 ? [weigh(entry, memo, deposit)] : [];
  }

  const reference = "reference" in memo ? memo.reference : null;
  const cited = open.find(({ number }) => number === reference);
  if (cited) return [weigh(entry, memo, [cited])];
  if (memo.kind !== "pix") return [];

  const candidates = findByPayer(entry, memo, open);
  // The cited sale is already paid, so only another one of the same customer makes sense.
  return reference === null
    ? candidates
    : candidates.filter((one) => isExact(one) && one.name === "same");
}

function findByPayer(
  entry: Entry,
  memo: Memo & { kind: "pix" },
  open: readonly Sale[],
): Candidate[] {
  const recent = open.filter(({ method, date }) => {
    const days = daysBetween(date, entry.date);
    return method !== "card" && days >= 0 && days <= DAYS_BACK;
  });
  const fitting = recent.filter(
    ({ customer }) => compareNames(memo.payer, customer) !== "other",
  );
  const sets = [
    ...Map.groupBy(fitting, ({ customerId }) => customerId).values(),
  ].flatMap((sales) => setsThatAddUpTo(entry.cents, sales));
  const inSets = new Set(sets.flat());

  return [
    ...recent.filter((sale) => !inSets.has(sale)).map((sale) => [sale]),
    ...sets,
  ]
    .map((sales) => weigh(entry, memo, sales))
    .map((candidate) => ({
      candidate,
      place: EVIDENCE.findIndex((fits) => fits(candidate, entry)),
    }))
    .filter(({ place }) => place >= 0)
    .sort((a, b) => a.place - b.place || byDistance(a.candidate, b.candidate))
    .slice(0, MAX_CANDIDATES)
    .map(({ candidate }) => candidate);
}

/** Any other open sale, by its number, its amount or the name of the customer. */
export function searchSales(
  entry: Entry,
  text: string,
  open: readonly Sale[],
): Found {
  if (!canSearch(entry)) return { total: 0, closest: [] };
  const memo = readMemo(entry);
  const number = /^#?(\d+)$/.exec(text.trim())?.[1];
  const cents = parseCents(text);
  const words = nameWords(text);
  const isWanted = (sale: Sale) =>
    String(sale.number) === number ||
    sale.cents === cents ||
    (words.length > 0 &&
      words.every((word) => plain(sale.customer).includes(word)));

  const found = open
    .filter((sale) => sale.method !== "card" && isWanted(sale))
    .map((sale) => weigh(entry, memo, [sale]))
    .sort(byDistance);
  return { total: found.length, closest: found.slice(0, MAX_FOUND) };
}

/** A card deposit pays all the sales of its day, and money that went out pays none. */
export function canSearch(entry: Entry): boolean {
  return entry.cents > 0 && readMemo(entry).kind !== "card";
}

function weigh(entry: Entry, memo: Memo, sales: Sale[]): Candidate {
  const [first] = sales;
  return {
    sales,
    differenceCents: entry.cents - netOf(sales),
    days:
      first!.method === "card"
        ? null
        : Math.min(...sales.map(({ date }) => daysBetween(date, entry.date))),
    name:
      memo.kind === "pix" ? compareNames(memo.payer, first!.customer) : null,
  };
}

/** The closest amount first, and then the closest day. */
function byDistance(a: Candidate, b: Candidate): number {
  return (
    Math.abs(a.differenceCents) - Math.abs(b.differenceCents) ||
    Math.abs(a.days ?? 0) - Math.abs(b.days ?? 0)
  );
}
