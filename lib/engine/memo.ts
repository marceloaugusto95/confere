import type { Entry } from "@/lib/engine/types";

/** What the description of an entry says. */
export type Memo =
  | { kind: "pix"; payer: string; reference: number | null }
  | { kind: "boleto"; reference: number }
  | { kind: "card"; acquirer: string }
  | { kind: "bank_fee" | "own_transfer" | "other" };

const PIX = /^PIX RECEBIDO (.+?)(?: PEDIDO (\d+))?$/;
const BOLETO = /^LIQUIDACAO BOLETO TITULO (\d+)$/;
const CARD = /^DEPOSITO CARTOES (.+)$/;

export function readMemo({ memo, cents }: Pick<Entry, "memo" | "cents">): Memo {
  if (memo === "TRANSF ENTRE CONTAS PROPRIAS") return { kind: "own_transfer" };
  if (cents < 0) {
    return { kind: memo.startsWith("TARIFA ") ? "bank_fee" : "other" };
  }
  const pix = PIX.exec(memo);
  if (pix) {
    const [, payer = "", reference] = pix;
    return {
      kind: "pix",
      payer,
      reference: reference ? Number(reference) : null,
    };
  }
  const boleto = BOLETO.exec(memo);
  if (boleto) return { kind: "boleto", reference: Number(boleto[1]) };
  const card = CARD.exec(memo);
  if (card) return { kind: "card", acquirer: card[1]! };
  return { kind: "other" };
}
