import { describe, expect, it } from "vitest";
import {
  type Candidate,
  findCandidates,
  searchSales,
} from "@/lib/engine/candidates";
import { reconcile } from "@/lib/engine/reconcile";
import type { Sale } from "@/lib/engine/types";
import { parseOfx } from "@/lib/ofx";
import { buildSample } from "@/lib/sample/build";
import { anEntry, aSale } from "./builders";

const numbers = (candidates: Candidate[]) =>
  candidates.map(({ sales }) => sales.map(({ number }) => number));

describe("findCandidates", () => {
  it("puts the best evidence first", () => {
    const joao = { customer: "João Souza" };
    const open = [
      aSale(1, { ...joao }),
      aSale(2, { customerId: 9, cents: 6_000 }),
      aSale(3, { customerId: 9, cents: 4_000 }),
      aSale(4, { customer: "Maria da Silva Prado", cents: 9_900 }),
      aSale(5, { customer: "Maria Silva", date: "2026-11-09" }),
      aSale(6, { customer: "Maria Silva" }),
    ];
    expect(numbers(findCandidates(anEntry(), open))).toEqual([
      // The amount and the name, first the closest day.
      [6],
      [5],
      // Two purchases of one customer.
      [2, 3],
      // The name, and almost the amount.
      [4],
      // Only the amount.
      [1],
    ]);
  });

  it("says what fits and what does not", () => {
    const open = [
      aSale(1, { customer: "Maria Silva", cents: 10_090, date: "2026-11-08" }),
    ];
    expect(findCandidates(anEntry(), open)).toEqual([
      { sales: open, differenceCents: -90, days: 2, name: "same" },
    ]);
  });

  it("shows at most five", () => {
    const open = Array.from({ length: 9 }, (_, index) => aSale(index + 1));
    expect(findCandidates(anEntry(), open)).toHaveLength(5);
  });

  it("accepts a first name alone, but after the whole name", () => {
    const open = [
      aSale(1, { customer: "Maria Prado" }),
      aSale(2, { customer: "Maria Silva" }),
    ];
    const short = anEntry({ memo: "PIX RECEBIDO MARIA S" });
    expect(findCandidates(short, open)).toMatchObject([
      { sales: [{ number: 2 }], name: "weak" },
      { sales: [{ number: 1 }], name: "other" },
    ]);
  });

  it.each([
    ["sold after the payment", { date: "2026-11-11" }],
    ["sold long before", { date: "2026-11-02" }],
    ["paid by card", { method: "card", feeCents: 100 }],
    ["a boleto of someone else", { method: "boleto", customer: "Rui Dias" }],
    ["another person and another amount", { customer: "Rui Dias", cents: 1 }],
    ["a similar name and a distant amount", { customer: "Maria", cents: 1 }],
  ] as [string, Partial<Sale>][])("leaves out what is %s", (_, more) => {
    expect(findCandidates(anEntry(), [aSale(1, more)])).toEqual([]);
  });

  it("looks for the sale that was cited, whatever the amount", () => {
    const open = [aSale(1), aSale(2, { customer: "Rui Dias", cents: 99_000 })];
    const memo = "PIX RECEBIDO MARIA SILVA PEDIDO 2";
    expect(numbers(findCandidates(anEntry({ memo }), open))).toEqual([[2]]);
    const boleto = "LIQUIDACAO BOLETO TITULO 1";
    expect(numbers(findCandidates(anEntry({ memo: boleto }), open))).toEqual([
      [1],
    ]);
  });

  it("suggests another purchase of the customer when the cited one is already paid", () => {
    const memo = "PIX RECEBIDO MARIA SILVA PEDIDO 7";
    const open = [aSale(1), aSale(2, { customer: "Rui Dias" })];
    expect(numbers(findCandidates(anEntry({ memo }), open))).toEqual([[1]]);
  });

  it("offers a whole card deposit, with its fees", () => {
    const card = {
      method: "card",
      acquirer: "DUNA",
      depositDate: "2026-11-10",
      feeCents: 200,
    } as const;
    const open = [
      aSale(1, card),
      aSale(2, card),
      aSale(3, { ...card, acquirer: "SERRA" }),
      aSale(4, { ...card, depositDate: "2026-11-11" }),
      aSale(5),
    ];
    const deposit = anEntry({ memo: "DEPOSITO CARTOES DUNA", cents: 19_000 });
    expect(findCandidates(deposit, open)).toEqual([
      {
        sales: open.slice(0, 2),
        differenceCents: -600,
        days: null,
        name: null,
      },
    ]);
  });

  it("has nothing to say about money that went out", () => {
    const fee = anEntry({ memo: "AJUSTE", cents: -10_000 });
    expect(findCandidates(fee, [aSale(1)])).toEqual([]);
  });

  it("shows the right answer in almost every case that has one", () => {
    let cases = 0;
    let shown = 0;
    let first = 0;
    for (const seed of [11, 22, 33, 44, 55, 66]) {
      const { sales, statement, answers } = buildSample(seed);
      const entries = parseOfx(statement);
      const { settled, doubts } = reconcile(entries, sales);
      const used = new Set(settled.flatMap((item) => item.sales));
      const open = sales.filter((sale) => !used.has(sale));
      for (const { line } of doubts) {
        const entry = entries[line - 1]!;
        const answer = answers.get(entry.fitId)!;
        if (!("sales" in answer)) continue;
        cases += 1;
        const right = answer.sales.toSorted((a, b) => a - b).join();
        const place = numbers(findCandidates(entry, open)).findIndex(
          (offered) => offered.toSorted((a, b) => a - b).join() === right,
        );
        if (place >= 0) shown += 1;
        if (place === 0) first += 1;
      }
    }
    expect(cases).toBeGreaterThan(500);
    expect(shown / cases).toBeGreaterThan(0.97);
    expect(first / cases).toBeGreaterThan(0.9);
  });
});

describe("searchSales", () => {
  const open = [
    aSale(1001, { customer: "João Conceição", cents: 12_990 }),
    aSale(1002, { customer: "Maria Silva", date: "2026-11-07" }),
    aSale(1003, { customer: "Maria Souza", date: "2026-11-09" }),
  ];
  const search = (text: string) =>
    numbers(searchSales(anEntry(), text, open).closest).flat();

  it.each([
    ["1001", [1001]],
    ["#1001", [1001]],
    ["129,90", [1001]],
    ["R$ 129.90", [1001]],
    ["joao conceicao", [1001]],
    ["conceição", [1001]],
    // Both fit: the closest day comes first.
    ["maria", [1003, 1002]],
    ["silva maria", [1002]],
    ["100", [1003, 1002]],
    ["nobody", []],
    ["", []],
    ["  ", []],
  ])("finds %j", (text, expected) => {
    expect(search(text)).toEqual(expected);
  });

  it("does not offer what one entry cannot pay", () => {
    const fee = anEntry({ cents: -10_000 });
    const nothing = { total: 0, closest: [] };
    expect(searchSales(fee, "maria", open)).toEqual(nothing);
    const card = aSale(1004, { customer: "Maria Card", method: "card" });
    expect(searchSales(anEntry(), "card", [card])).toEqual(nothing);
    const deposit = anEntry({ memo: "DEPOSITO CARTOES DUNA" });
    expect(searchSales(deposit, "maria", open)).toEqual(nothing);
  });

  it("shows the ten closest, and says how many there are", () => {
    const many = Array.from({ length: 30 }, (_, index) => aSale(index + 1));
    const { total, closest } = searchSales(anEntry(), "maria", many);
    expect(total).toBe(30);
    expect(closest).toHaveLength(10);
  });
});
