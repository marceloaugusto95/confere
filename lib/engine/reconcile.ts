import { addDays, daysBetween } from "@/lib/dates";
import { lateCents } from "@/lib/engine/charges";
import { type Memo, readMemo } from "@/lib/engine/memo";
import { compareWords, type NameMatch, nameWords } from "@/lib/engine/names";
import type { Entry, NotSale, Sale } from "@/lib/engine/types";

/** How an entry was settled. "amount" only exists in the loose preset, which is measured and never applied. */
export type Rule =
  "not_sale" | "reference" | "late" | "card" | "payer" | "payer_sum" | "amount";

/** Why an entry was left for a person. */
export type Reason =
  | "paid_twice"
  | "different_amount"
  | "card_mismatch"
  | "several_options"
  | "name_unsure"
  | "no_sale";

export type Preset = "strict" | "balanced" | "loose";

export type Settled = {
  line: number;
  rule: Rule;
  sales: Sale[];
  notSale: NotSale | null;
  /** The entry minus what its sales should bring in. */
  differenceCents: number;
};

export type Doubt = { line: number; reason: Reason };

/** Every entry is in one of the two lists, and no sale is used twice. */
export type Reconciliation = { settled: Settled[]; doubts: Doubt[] };

/** A pix usually arrives on the day of the sale, and rarely later than this. */
export const PIX_DAYS = 3;
const LOOSE_DAYS = 7;
/** A boleto paid before a long weekend is credited this many days later. */
const CREDIT_DAYS = 4;

/**
 * Finds the sale, or the sales, that each entry pays. The rules go from the
 * surest to the least sure, and an entry that one of them settles is out of the
 * way of the next. The same input always gives the same result.
 */
export function reconcile(
  entries: readonly Entry[],
  sales: readonly Sale[],
  preset: Preset = "balanced",
): Reconciliation {
  const run = new Run(entries, sales);
  run.setNotSalesAside();
  run.matchReferences();
  run.matchLateBoletos();
  run.matchCardDeposits();
  if (preset === "balanced") {
    run.matchPayers();
    run.matchSeveralSalesOfOnePayer();
  }
  if (preset === "loose") run.matchAmounts();
  return run.finish();
}

type Line = Entry & { read: Memo };
/** A pix that only shows who paid. */
type NamedLine = Entry & { payer: string };

class Run {
  readonly #lines: Line[];
  /** From the oldest to the newest. */
  readonly #sales: Sale[];
  readonly #byNumber: Map<number, Sale>;
  readonly #settled = new Map<number, Settled>();
  readonly #used = new Set<Sale>();
  /** Entries with more than one possible answer. */
  readonly #ambiguous = new Set<number>();
  readonly #words = new Map<string, string[]>();

  constructor(entries: readonly Entry[], sales: readonly Sale[]) {
    this.#lines = entries.map((entry) => ({ ...entry, read: readMemo(entry) }));
    this.#sales = sales.toSorted((a, b) =>
      a.date === b.date ? a.number - b.number : a.date < b.date ? -1 : 1,
    );
    this.#byNumber = new Map(sales.map((sale) => [sale.number, sale]));
  }

  setNotSalesAside() {
    for (const line of this.#lines) {
      const { kind } = line.read;
      if (kind === "bank_fee" || kind === "own_transfer") {
        this.#settle(line, "not_sale", [], kind);
      }
    }
  }

  matchReferences() {
    for (const line of this.#lines) {
      const sale = this.#citedBy(line);
      if (sale && this.#isOpen(sale) && sale.cents === line.cents) {
        this.#settle(line, "reference", [sale]);
      }
    }
  }

  matchLateBoletos() {
    for (const line of this.#waiting()) {
      const sale = this.#citedBy(line);
      if (!sale?.dueDate || !this.#isOpen(sale)) continue;
      const sinceDue = daysBetween(sale.dueDate, line.date);
      const isCharge = Array.from(
        { length: CREDIT_DAYS + 1 },
        (_, back) => sinceDue - back,
      ).some(
        (late) =>
          late > 0 && line.cents - sale.cents === lateCents(sale.cents, late),
      );
      if (isCharge) this.#settle(line, "late", [sale]);
    }
  }

  matchCardDeposits() {
    const deposits = Map.groupBy(
      this.#sales.filter(({ method }) => method === "card"),
      ({ acquirer, depositDate }) => `${acquirer} ${depositDate}`,
    );
    for (const line of this.#waiting()) {
      if (line.read.kind !== "card") continue;
      const group = deposits
        .get(`${line.read.acquirer} ${line.date}`)
        ?.filter((sale) => this.#isOpen(sale));
      if (group && netOf(group) === line.cents) {
        this.#settle(line, "card", group);
      }
    }
  }

  /**
   * The name and the amount are enough only when they lead to a single customer,
   * and when nobody else with a fitting name paid the same amount in those days.
   */
  matchPayers() {
    const byCents = Map.groupBy(this.#openPix(), ({ cents }) => cents);
    const options = new Map(
      this.#waitingNamed().map((line) => [
        line,
        soldBefore(line, PIX_DAYS, byCents.get(line.cents) ?? []).filter(
          (sale) => this.#name(line, sale) === "same",
        ),
      ]),
    );
    const payers = new Map<Sale, Set<string>>();
    for (const [{ payer }, sales] of options) {
      for (const sale of sales) {
        payers.set(sale, (payers.get(sale) ?? new Set()).add(payer));
      }
    }

    for (const [line, sales] of options) {
      const isContested = sales.some((sale) => payers.get(sale)!.size > 1);
      if (isContested || countCustomers(sales) > 1) {
        this.#ambiguous.add(line.line);
        continue;
      }
      const oldest = sales.find((sale) => this.#isOpen(sale));
      if (oldest) this.#settle(line, "payer", [oldest]);
    }
  }

  /** One pix for two or three purchases of the same customer. */
  matchSeveralSalesOfOnePayer() {
    const byCustomer = Map.groupBy(
      this.#openPix(),
      ({ customerId }) => customerId,
    );
    for (const line of this.#waitingNamed()) {
      if (this.#ambiguous.has(line.line)) continue;
      const sets = [...byCustomer.values()]
        .filter(([sale]) => this.#name(line, sale!) === "same")
        .map((sales) => sales.filter((sale) => this.#isOpen(sale)))
        .flatMap((sales) =>
          setsThatAddUpTo(line.cents, soldBefore(line, PIX_DAYS, sales)),
        );
      if (sets.length === 1) this.#settle(line, "payer_sum", sets[0]!);
      if (sets.length > 1) this.#ambiguous.add(line.line);
    }
  }

  /** What a careless system does: any recent sale of the same amount will do. */
  matchAmounts() {
    const byCents = Map.groupBy(
      this.#sales.filter(({ method }) => method !== "card"),
      ({ cents }) => cents,
    );
    for (const line of this.#waitingNamed()) {
      const sales = byCents.get(line.cents) ?? [];
      const newest = soldBefore(line, LOOSE_DAYS, sales).findLast((sale) =>
        this.#isOpen(sale),
      );
      if (newest) this.#settle(line, "amount", [newest]);
    }
  }

  finish(): Reconciliation {
    const settled = [...this.#settled.values()].sort((a, b) => a.line - b.line);
    const paid = new Set(
      this.#lines
        .filter(({ line }) => this.#settled.get(line)?.sales.length)
        .map(textOf),
    );
    const open = this.#openPix();
    const doubts = this.#waiting().map((line) => ({
      line: line.line,
      reason: this.#reasonFor(line, paid, open),
    }));
    return { settled, doubts };
  }

  /** The first reason that applies. `paid` has the text of the entries that paid sales. */
  #reasonFor(line: Line, paid: Set<string>, open: Sale[]): Reason {
    const cited = this.#citedBy(line);
    const isRepeated =
      cited && !this.#isOpen(cited) && cited.cents === line.cents;
    if (isRepeated || paid.has(textOf(line))) return "paid_twice";
    if (cited) return "different_amount";
    if (line.read.kind === "card") return "card_mismatch";
    const named = asNamed(line);
    if (!named) return "no_sale";
    if (this.#ambiguous.has(line.line)) return "several_options";

    const recent = soldBefore(line, PIX_DAYS, open);
    const sameAmount = recent.filter(({ cents }) => cents === line.cents);
    const fitting = sameAmount.filter(
      (sale) => this.#name(named, sale) !== "other",
    );
    if (countCustomers(fitting) > 1) return "several_options";
    if (fitting.length > 0) return "name_unsure";
    const isKnown = recent.some((sale) => this.#name(named, sale) === "same");
    if (isKnown) return "different_amount";
    return sameAmount.length > 0 ? "name_unsure" : "no_sale";
  }

  #settle(
    { line, cents }: Entry,
    rule: Rule,
    sales: Sale[],
    notSale: NotSale | null = null,
  ) {
    for (const sale of sales) this.#used.add(sale);
    const differenceCents = notSale ? 0 : cents - netOf(sales);
    this.#settled.set(line, { line, rule, sales, notSale, differenceCents });
  }

  #isOpen(sale: Sale): boolean {
    return !this.#used.has(sale);
  }

  #waiting(): Line[] {
    return this.#lines.filter(({ line }) => !this.#settled.has(line));
  }

  #waitingNamed(): NamedLine[] {
    return this.#waiting().flatMap((line) => asNamed(line) ?? []);
  }

  #openPix(): Sale[] {
    return this.#sales.filter(
      (sale) => sale.method === "pix" && this.#isOpen(sale),
    );
  }

  #citedBy({ read }: Line): Sale | undefined {
    const reference = "reference" in read ? read.reference : null;
    return reference === null ? undefined : this.#byNumber.get(reference);
  }

  #name({ payer }: NamedLine, { customer }: Sale): NameMatch {
    return compareWords(this.#wordsOf(payer), this.#wordsOf(customer));
  }

  #wordsOf(name: string): string[] {
    let words = this.#words.get(name);
    if (!words) this.#words.set(name, (words = nameWords(name)));
    return words;
  }
}

function asNamed(line: Line): NamedLine | null {
  const { read } = line;
  if (read.kind !== "pix" || read.reference !== null) return null;
  return { ...line, payer: read.payer };
}

/** The sales from the day of the entry and from the days before it. */
function soldBefore({ date }: Entry, days: number, sales: Sale[]): Sale[] {
  const first = addDays(date, -days);
  return sales.filter((sale) => first <= sale.date && sale.date <= date);
}

/** What the sales bring into the account. */
export function netOf(sales: readonly Sale[]): number {
  return sales.reduce((sum, { cents, feeCents }) => sum + cents - feeCents, 0);
}

function countCustomers(sales: readonly Sale[]): number {
  return new Set(sales.map(({ customerId }) => customerId)).size;
}

function textOf({ memo, cents }: Entry): string {
  return `${cents} ${memo}`;
}

/** Every pair and every trio of sales with this total. */
export function setsThatAddUpTo(
  cents: number,
  sales: readonly Sale[],
): Sale[][] {
  const sets: Sale[][] = [];
  sales.forEach((first, one) => {
    sales.slice(one + 1).forEach((second, two) => {
      const missing = cents - first.cents - second.cents;
      if (missing === 0) sets.push([first, second]);
      for (const third of sales.slice(one + two + 2)) {
        if (third.cents === missing) sets.push([first, second, third]);
      }
    });
  });
  return sets;
}
