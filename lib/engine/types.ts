/** Days are the text "YYYY-MM-DD", without a time zone. Money is in whole cents. */

/** One line of the bank statement. */
export type Entry = {
  /** Its position in the statement, from 1. */
  line: number;
  /** The identifier that the bank gave it. */
  fitId: string;
  date: string;
  /** Negative when money left the account. */
  cents: number;
  memo: string;
};

export type Sale = {
  /** The order number, which the payer may cite. */
  number: number;
  date: string;
  customerId: number;
  customer: string;
  method: "pix" | "boleto" | "card";
  cents: number;
  /** What the card processor keeps. */
  feeCents: number;
  /** Only for boletos. */
  dueDate: string | null;
  /** Only for cards: who deposits it, and when. */
  acquirer: string | null;
  depositDate: string | null;
};

/** What an entry can be when it pays no sale. */
export type NotSale = "bank_fee" | "own_transfer" | "paid_twice" | "other";
