import { describe, expect, it } from "vitest";
import { entryRows, saleRows } from "@/lib/export";
import { dictionaryOf } from "@/lib/i18n";
import type { EntryState } from "@/lib/queries";

const t = dictionaryOf("en");

const settled: EntryState = {
  line: 7,
  fitId: "F7",
  date: "2026-11-03",
  cents: 12_990,
  memo: "PIX RECEBIDO JOAO P ALMEI",
  status: "settled",
  reason: null,
  rule: "payer",
  notSale: null,
  differenceCents: 0,
  decidedBy: "system",
  approvedBy: null,
  note: null,
  isRight: true,
};

const resultOf = (entry: Partial<EntryState>) =>
  entryRows([{ ...settled, ...entry }], t)[1]!;

describe("the entries for a spreadsheet", () => {
  it("have a title for each column", () => {
    const [titles, row] = entryRows([settled], t);
    expect(titles).toEqual(t.csv.entries);
    expect(row).toHaveLength(titles!.length);
  });

  it("say how the system settled one", () => {
    expect(resultOf({})).toEqual([
      7,
      "2026-11-03",
      "PIX RECEBIDO JOAO P ALMEI",
      { cents: 12_990 },
      "settled",
      "Name and amount",
      { cents: 0 },
      "system",
      null,
      "agrees",
      null,
    ]);
  });

  it("say what is not a sale", () => {
    const fee = { cents: -990, rule: "not_sale", notSale: "bank_fee" } as const;
    expect(resultOf(fee)[5]).toBe("Bank fee");
  });

  it("name the people who decided", () => {
    const row = resultOf({
      rule: null,
      decidedBy: "analyst",
      approvedBy: "manager",
      differenceCents: -500,
      isRight: false,
    });
    expect(row.slice(4, 10)).toEqual([
      "settled",
      "sale",
      { cents: -500 },
      "Ana",
      "Marta",
      "disagrees",
    ]);
  });

  it("have no result while nobody decided", () => {
    const row = resultOf({
      status: "review",
      rule: null,
      decidedBy: null,
      isRight: null,
      note: "asked the customer",
    });
    expect(row.slice(4)).toEqual([
      "in review",
      null,
      null,
      null,
      null,
      null,
      "asked the customer",
    ]);
  });
});

describe("the sales for a spreadsheet", () => {
  it("say which entry paid each one", () => {
    const sale = {
      number: 40112,
      date: "2026-11-01",
      customerId: 3,
      customer: "João Pedro Almeida",
      method: "boleto",
      cents: 23_000,
      feeCents: 0,
      dueDate: "2026-11-08",
      acquirer: null,
      depositDate: null,
      paidBy: 912,
    } as const;
    const [titles, row, open] = saleRows([sale, { ...sale, paidBy: null }], t);
    expect(titles).toEqual(t.csv.sales);
    expect(row).toEqual([
      40112,
      "2026-11-01",
      "João Pedro Almeida",
      "Boleto",
      { cents: 23_000 },
      { cents: 0 },
      "2026-11-08",
      null,
      912,
    ]);
    expect(open!.at(-1)).toBeNull();
  });
});
