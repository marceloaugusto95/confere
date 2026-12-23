import { describe, expect, it } from "vitest";
import { lateCents } from "@/lib/engine/charges";
import { reconcile, type Preset } from "@/lib/engine/reconcile";
import type { Entry, Sale } from "@/lib/engine/types";

let line = 0;
const entry = (memo: string, cents: number, date = "2026-11-10"): Entry => ({
  line: (line += 1),
  fitId: `f${line}`,
  date,
  cents,
  memo,
});

const sale = (number: number, more: Partial<Sale> = {}): Sale => ({
  number,
  date: "2026-11-10",
  customerId: number,
  customer: "Maria Silva",
  method: "pix",
  cents: 10_000,
  feeCents: 0,
  dueDate: null,
  acquirer: null,
  depositDate: null,
  ...more,
});

const boleto = (number: number, more: Partial<Sale> = {}) =>
  sale(number, {
    method: "boleto",
    date: "2026-11-01",
    dueDate: "2026-11-08",
    ...more,
  });

const card = (number: number, more: Partial<Sale> = {}) =>
  sale(number, {
    method: "card",
    feeCents: 250,
    acquirer: "DUNA",
    depositDate: "2026-11-10",
    ...more,
  });

/** What happened to each entry, in short: how it was settled and by which sales, or why it was not. */
function outcomes(entries: Entry[], sales: Sale[], preset?: Preset) {
  const { settled, doubts } = reconcile(entries, sales, preset);
  return entries.map(({ line: wanted }) => {
    const done = settled.find((item) => item.line === wanted);
    if (!done) return doubts.find((item) => item.line === wanted)!.reason;
    return [done.rule, done.notSale ?? done.sales.map(({ number }) => number)];
  });
}

describe("lateCents", () => {
  it.each([
    // R$ 100.00, 10 days: 2.00 and 0.33.
    [10_000, 10, 233],
    // R$ 574.90, 11 days: 11.50 and 2.11.
    [57_490, 11, 1361],
    // R$ 575.90, 1 day: 11.52 and 0.19.
    [57_590, 1, 1171],
  ])("of %i cents, %i days late, is %i", (cents, days, expected) => {
    expect(lateCents(cents, days)).toBe(expected);
  });
});

describe("the rules", () => {
  it("recognizes what is not a sale", () => {
    const entries = [
      entry("TARIFA PIX COBRANCA", -890),
      entry("TRANSF ENTRE CONTAS PROPRIAS", 50_000),
      entry("TRANSF ENTRE CONTAS PROPRIAS", -50_000),
    ];
    expect(outcomes(entries, [])).toEqual([
      ["not_sale", "bank_fee"],
      ["not_sale", "own_transfer"],
      ["not_sale", "own_transfer"],
    ]);
  });

  it("matches a sale that the payer cites, whoever the payer is", () => {
    const entries = [
      entry("PIX RECEBIDO JOAO COSTA PEDIDO 2", 10_000),
      entry("LIQUIDACAO BOLETO TITULO 3", 10_000),
    ];
    expect(outcomes(entries, [sale(1), sale(2), boleto(3)])).toEqual([
      ["reference", [2]],
      ["reference", [3]],
    ]);
  });

  it("matches a boleto paid late, with its fine and interest", () => {
    // Due on Sunday the 8th, paid on Tuesday the 10th and credited on the 11th.
    const cents = 10_000 + lateCents(10_000, 2);
    const paid = entry("LIQUIDACAO BOLETO TITULO 1", cents, "2026-11-11");
    const { settled } = reconcile([paid], [boleto(1)]);
    expect(settled).toMatchObject([{ rule: "late", differenceCents: 207 }]);
  });

  it("counts the days until the payment, even with a long weekend before the credit", () => {
    // Paid on Thursday the 19th. Friday was a holiday.
    const paying = (days: number) => {
      const cents = 10_000 + lateCents(10_000, days);
      const memo = "LIQUIDACAO BOLETO TITULO 1";
      return outcomes([entry(memo, cents, "2026-11-23")], [boleto(1)]);
    };
    expect(paying(11)).toEqual([["late", [1]]]);
    // No long weekend is that long.
    expect(paying(10)).toEqual(["different_amount"]);
  });

  it("matches a card deposit with the sales of that processor and day, minus the fees", () => {
    const sales = [
      card(1),
      card(2, { cents: 5_000, feeCents: 120 }),
      card(3, { acquirer: "SERRA" }),
      card(4, { depositDate: "2026-11-11" }),
    ];
    const deposit = entry("DEPOSITO CARTOES DUNA", 9_750 + 4_880);
    expect(outcomes([deposit], sales)).toEqual([["card", [1, 2]]]);
  });

  it("matches the name of the payer up to 3 days after the sale", () => {
    const sales = [sale(1, { date: "2026-11-07" })];
    const paidOn = (date: string) =>
      outcomes([entry("PIX RECEBIDO MARIA SILVA", 10_000, date)], sales);
    expect(paidOn("2026-11-10")).toEqual([["payer", [1]]]);
    expect(paidOn("2026-11-07")).toEqual([["payer", [1]]]);
    expect(paidOn("2026-11-11")).toEqual(["no_sale"]);
    expect(paidOn("2026-11-06")).toEqual(["no_sale"]);
  });

  it("only looks for a name among pix sales", () => {
    const paid = entry("PIX RECEBIDO MARIA SILVA", 10_000);
    const sales = [boleto(1, { date: "2026-11-10" }), card(2)];
    expect(outcomes([paid], sales)).toEqual(["no_sale"]);
  });

  it("matches two equal purchases of the same person, the oldest first", () => {
    const sales = [
      sale(2, { customerId: 9 }),
      sale(1, { customerId: 9, date: "2026-11-08" }),
    ];
    const entries = [
      entry("PIX RECEBIDO MARIA SILVA", 10_000),
      entry("PIX RECEBIDO MARIA SILVA", 10_000, "2026-11-11"),
    ];
    expect(outcomes(entries, sales)).toEqual([
      ["payer", [1]],
      ["payer", [2]],
    ]);
  });

  it("matches one payment for two or three purchases of the same person", () => {
    const customerId = 9;
    const sales = [
      sale(1, { customerId, cents: 3_000 }),
      sale(2, { customerId, cents: 4_000 }),
      sale(3, { customerId, cents: 5_500 }),
      sale(4, { cents: 5_000 }),
    ];
    const paying = (cents: number) =>
      outcomes([entry("PIX RECEBIDO MARIA SILVA", cents)], sales);
    expect(paying(7_000)).toEqual([["payer_sum", [1, 2]]]);
    expect(paying(12_500)).toEqual([["payer_sum", [1, 2, 3]]]);
    // It would take a purchase of another Maria Silva.
    expect(paying(8_000)).toEqual(["different_amount"]);
  });
});

describe("the doubts", () => {
  it("a sale paid twice, by reference or by name", () => {
    const cited = "PIX RECEBIDO JOAO COSTA PEDIDO 1";
    const named = "PIX RECEBIDO MARIA SILVA";
    const entries = [
      entry(cited, 10_000),
      entry(cited, 10_000, "2026-11-12"),
      // It cites the same sale, but it is not the same payment again.
      entry(cited, 9_000),
      entry(named, 20_000),
      entry(named, 20_000),
      // The sale is already 5 days old, but the entry is the same.
      entry(named, 20_000, "2026-11-15"),
    ];
    const sales = [sale(1), sale(2, { cents: 20_000 })];
    expect(outcomes(entries, sales)).toEqual([
      ["reference", [1]],
      "paid_twice",
      "different_amount",
      ["payer", [2]],
      "paid_twice",
      "paid_twice",
    ]);
  });

  it("the right sale with another amount, by reference or by name", () => {
    const entries = [
      entry("PIX RECEBIDO JOAO COSTA PEDIDO 1", 9_990),
      entry("LIQUIDACAO BOLETO TITULO 2", 10_208, "2026-11-11"),
      entry("PIX RECEBIDO MARIA SILVA", 20_000),
    ];
    const sales = [
      sale(1, { customer: "João Costa" }),
      boleto(2),
      sale(3, { cents: 20_010 }),
    ];
    expect(outcomes(entries, sales)).toEqual([
      "different_amount",
      "different_amount",
      "different_amount",
    ]);
  });

  it("a card deposit that does not add up", () => {
    const deposits = [
      entry("DEPOSITO CARTOES DUNA", 9_749),
      entry("DEPOSITO CARTOES SERRA", 9_750),
    ];
    expect(outcomes(deposits, [card(1)])).toEqual([
      "card_mismatch",
      "card_mismatch",
    ]);
  });

  it("two customers with the same name and the same price", () => {
    const paid = entry("PIX RECEBIDO MARIA SILVA", 10_000);
    const sales = [sale(1), sale(2, { customer: "Maria Silva Santos" })];
    expect(outcomes([paid], sales)).toEqual(["several_options"]);
    // Two purchases of a third one with the same total do not end the doubt.
    const third = [4_000, 6_000].map((cents, index) =>
      sale(index + 3, { customerId: 9, cents }),
    );
    expect(outcomes([paid], [...sales, ...third])).toEqual(["several_options"]);
  });

  it("two payers for the same sale", () => {
    const entries = [
      entry("PIX RECEBIDO MARIA SILVA", 10_000),
      entry("PIX RECEBIDO MARIA SANTOS", 10_000),
    ];
    const sales = [sale(1, { customer: "Maria Silva Santos" })];
    expect(outcomes(entries, sales)).toEqual([
      "several_options",
      "several_options",
    ]);
  });

  it("two sets of purchases with the same total", () => {
    const customerId = 9;
    const sales = [3_000, 7_000, 4_000, 6_000].map((cents, index) =>
      sale(index + 1, { customerId, cents }),
    );
    const paid = entry("PIX RECEBIDO MARIA SILVA", 10_000);
    expect(outcomes([paid], sales)).toEqual(["several_options"]);
  });

  it("the right amount from someone else, or from a name that is too short", () => {
    const paying = (payer: string) =>
      outcomes([entry(`PIX RECEBIDO ${payer}`, 10_000)], [sale(1)]);
    expect(paying("JOAO COSTA")).toEqual(["name_unsure"]);
    expect(paying("MARIA S")).toEqual(["name_unsure"]);
  });

  it("money without a sale", () => {
    const entries = [
      entry("PIX RECEBIDO JOAO COSTA", 12_345),
      entry("PIX RECEBIDO JOAO COSTA PEDIDO 99", 10_000),
      entry("RESGATE APLICACAO", 10_000),
      entry("PAGAMENTO FORNECEDOR", -10_000),
    ];
    expect(outcomes(entries, [sale(1)])).toEqual([
      "no_sale",
      "no_sale",
      "no_sale",
      "no_sale",
    ]);
  });
});

it("never uses an entry that cites a sale to pay another one", () => {
  const paid = entry("PIX RECEBIDO MARIA SILVA PEDIDO 1", 10_000);
  const sales = [sale(1, { cents: 9_000 }), sale(2)];
  expect(outcomes([paid], sales)).toEqual(["different_amount"]);
  expect(outcomes([paid], sales, "loose")).toEqual(["different_amount"]);
});

describe("the presets", () => {
  const sales = [
    sale(1),
    sale(2, { customer: "Ana Lima", date: "2026-11-04" }),
    sale(3, { customer: "Rui Dias", cents: 5_000 }),
  ];
  const entries = [
    entry("PIX RECEBIDO MARIA SILVA PEDIDO 1", 10_000),
    // The wrong person, 6 days later.
    entry("PIX RECEBIDO JOAO COSTA", 10_000),
    entry("PIX RECEBIDO RUI DIAS", 5_000),
  ];

  it("strict only trusts what cites a sale", () => {
    expect(outcomes(entries, sales, "strict")).toEqual([
      ["reference", [1]],
      "no_sale",
      "name_unsure",
    ]);
  });

  it("loose takes any sale of the same amount, up to 7 days old", () => {
    expect(outcomes(entries, sales, "loose")).toEqual([
      ["reference", [1]],
      ["amount", [2]],
      ["amount", [3]],
    ]);
    const old = sale(9, { date: "2026-11-02" });
    expect(outcomes([entries[1]!], [old], "loose")).toEqual(["no_sale"]);
  });
});
