import { type Lang, LOCALES } from "@/lib/lang";

const money = byLang({ style: "currency", currency: "BRL" });
const amount = byLang({ minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatMoney(cents: number, lang: Lang): string {
  return money[lang].format(cents / 100);
}

/** For columns, where the currency would only be repeated. */
export function formatAmount(cents: number, lang: Lang): string {
  return amount[lang].format(cents / 100);
}

/** Thousands and cents may be written with commas or with points. */
const AMOUNT = /^(-?)(\d{1,3}(?:[.,]\d{3}){1,2}|\d{1,9})(?:[.,](\d{1,2}))?$/;

/** Reads what a person types in a search, in either language. */
export function parseCents(text: string): number | null {
  const match = AMOUNT.exec(text.replace(/R\$|\s/g, ""));
  if (!match) return null;
  const [, sign, whole = "", cents = ""] = match;
  const total = Number(whole.replace(/\D/g, "") + cents.padEnd(2, "0"));
  return sign ? -total : total;
}

function byLang(options: Intl.NumberFormatOptions) {
  return {
    en: new Intl.NumberFormat(LOCALES.en, options),
    pt: new Intl.NumberFormat(LOCALES.pt, options),
  };
}
