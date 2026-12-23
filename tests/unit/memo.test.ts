import { describe, expect, it } from "vitest";
import { readMemo } from "@/lib/engine/memo";

describe("readMemo", () => {
  it.each([
    [
      "PIX RECEBIDO MARIA S SANTOS PEDIDO 34127",
      { kind: "pix", payer: "MARIA S SANTOS", reference: 34127 },
    ],
    [
      "PIX RECEBIDO MARIA S SANTOS",
      { kind: "pix", payer: "MARIA S SANTOS", reference: null },
    ],
    ["LIQUIDACAO BOLETO TITULO 34127", { kind: "boleto", reference: 34127 }],
    ["DEPOSITO CARTOES DUNA", { kind: "card", acquirer: "DUNA" }],
    ["TRANSF ENTRE CONTAS PROPRIAS", { kind: "own_transfer" }],
    ["RESGATE APLICACAO", { kind: "other" }],
    // Money that comes in with this text is not a fee.
    ["TARIFA PIX COBRANCA", { kind: "other" }],
  ])("reads %s", (memo, expected) => {
    expect(readMemo({ memo, cents: 100 })).toEqual(expected);
  });

  it.each([
    ["TARIFA PIX COBRANCA", { kind: "bank_fee" }],
    ["TRANSF ENTRE CONTAS PROPRIAS", { kind: "own_transfer" }],
    // Money that goes out never pays a sale.
    ["PIX RECEBIDO MARIA SANTOS", { kind: "other" }],
    ["LIQUIDACAO BOLETO TITULO 34127", { kind: "other" }],
    ["DEPOSITO CARTOES DUNA", { kind: "other" }],
  ])("reads %s when money goes out", (memo, expected) => {
    expect(readMemo({ memo, cents: -100 })).toEqual(expected);
  });
});
