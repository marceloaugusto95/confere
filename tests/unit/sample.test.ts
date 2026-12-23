import { beforeAll, describe, expect, it } from "vitest";
import { nextBusinessDay, addDays } from "@/lib/dates";
import type { Entry, Sale } from "@/lib/engine/types";
import { parseOfx } from "@/lib/ofx";
import { buildSample, type Sample } from "@/lib/sample/build";

let sample: Sample;
let entries: Entry[];
let sales: Map<number, Sale>;

beforeAll(() => {
  sample = buildSample(20261123);
  entries = parseOfx(sample.statement);
  sales = new Map(sample.sales.map((sale) => [sale.number, sale]));
});

const paidBy = (entry: Entry): Sale[] => {
  const answer = sample.answers.get(entry.fitId)!;
  return "sales" in answer
    ? answer.sales.map((number) => sales.get(number)!)
    : [];
};
const net = (list: Sale[]) =>
  list.reduce((sum, { cents, feeCents }) => sum + cents - feeCents, 0);
const share = (test: (entry: Entry) => boolean) =>
  (100 * entries.filter(test).length) / entries.length;

describe("buildSample", () => {
  it("builds the same month from the same seed, and another from another", () => {
    expect(buildSample(20261123)).toEqual(sample);
    expect(buildSample(20261124).statement).not.toBe(sample.statement);
  });

  it("has 5,000 entries in the order of November 2026", () => {
    expect(entries).toHaveLength(5000);
    const days = entries.map(({ date }) => date);
    expect(days).toEqual(days.toSorted());
    expect([days[0], days.at(-1)]).toEqual(["2026-11-01", "2026-11-30"]);
  });

  it("has about 7,000 sales, numbered in the order of their days", () => {
    expect(sample.sales.length).toBeGreaterThan(6500);
    expect(sample.sales.length).toBeLessThan(7500);
    expect(sales.size).toBe(sample.sales.length);
    const numbers = sample.sales.map(({ number }) => number);
    expect(numbers).toEqual(numbers.toSorted((a, b) => a - b));
    const days = sample.sales.map(({ date }) => date);
    expect(days).toEqual(days.toSorted());
  });

  it("knows the answer of every entry, and no sale is in two answers", () => {
    expect([...sample.answers.keys()].toSorted()).toEqual(
      entries.map(({ fitId }) => fitId).toSorted(),
    );
    const used = entries.flatMap(paidBy);
    expect(used).not.toContain(undefined);
    expect(new Set(used).size).toBe(used.length);
  });

  it("has the mix of a real statement", () => {
    const cites = ({ memo }: Entry) => /\d{5}/.test(memo);
    const isLate = (entry: Entry) => {
      const [sale] = paidBy(entry);
      return (
        sale?.method === "boleto" &&
        addDays(sale.dueDate!, 1) < entry.date &&
        entry.cents > sale.cents
      );
    };
    const pix = (entry: Entry) => entry.memo.startsWith("PIX RECEBIDO");
    const boleto = (entry: Entry) => entry.memo.startsWith("LIQUIDACAO BOLETO");

    expect(share((entry) => pix(entry) && cites(entry))).toBeCloseTo(55, -1);
    expect(share((entry) => boleto(entry) && !isLate(entry))).toBeCloseTo(
      18,
      0,
    );
    expect(share((entry) => pix(entry) && !cites(entry))).toBeCloseTo(23, 0);
    expect(share(isLate)).toBeCloseTo(1.5, 1);
    expect(share(({ memo }) => memo.startsWith("DEPOSITO CARTOES"))).toBe(1.2);
    expect(share((entry) => pix(entry) && paidBy(entry).length > 1)).toBe(1);
    expect(share(({ memo }) => /^(TARIFA|TRANSF)/.test(memo))).toBe(1);
  });

  it("only departs from the sales in the few problem cases", () => {
    const odd = entries.filter((entry) => {
      const list = paidBy(entry);
      return list.length > 0 && net(list) !== entry.cents;
    });
    // 75 late, 18 with a wrong amount and 10 card deposits with a discount.
    expect(odd).toHaveLength(103);
  });

  it("leaves about 1.5% of the pix and boleto sales unpaid", () => {
    const paid = new Set(entries.flatMap(paidBy));
    const open = sample.sales.filter((sale) => !paid.has(sale));
    expect(open.every(({ method }) => method !== "card")).toBe(true);
    const all = sample.sales.filter(({ method }) => method !== "card");
    expect((100 * open.length) / all.length).toBeCloseTo(1.5, 1);
  });

  it("repeats prices and names, as in a real shop", () => {
    const prices = new Set(sample.sales.map(({ cents }) => cents));
    expect(prices.size).toBeLessThan(60);
    const customers = new Map(
      sample.sales.map(({ customerId, customer }) => [customerId, customer]),
    );
    expect(new Set(customers.values()).size).toBeLessThan(customers.size - 50);
  });

  it("only has bank business on days when banks work", () => {
    for (const { memo, date } of entries) {
      if (memo.startsWith("PIX")) continue;
      expect(nextBusinessDay(addDays(date, -1)), memo).toBe(date);
    }
  });

  it("shows names as a bank does", () => {
    for (const { memo } of entries) expect(memo).toMatch(/^[A-Z0-9 ]+$/);
  });
});
