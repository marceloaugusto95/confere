import type { Entry, Sale } from "@/lib/engine/types";

/** An entry of R$ 100.00 on Nov 10. */
export const anEntry = (more: Partial<Entry> = {}): Entry => ({
  line: 1,
  fitId: "f1",
  date: "2026-11-10",
  cents: 10_000,
  memo: "PIX RECEBIDO MARIA SILVA",
  ...more,
});

/** A sale of R$ 100.00 on Nov 10, each one of another customer. */
export const aSale = (number: number, more: Partial<Sale> = {}): Sale => ({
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
