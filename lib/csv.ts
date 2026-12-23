import type { Lang } from "@/lib/lang";

export type Cell = string | number | null | { cents: number };

/** Spreadsheets split the columns by the separator of the language of the computer. */
const FORMATS = {
  en: { separator: ",", decimal: "." },
  pt: { separator: ";", decimal: "," },
} satisfies Record<Lang, object>;

/** Without this mark, Excel reads the accents wrong. */
const BOM = "\uFEFF";

/** A text that starts like this would run as a formula when the file is opened. */
const FORMULA = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",;\r\n]/;

export function toCsv(rows: readonly (readonly Cell[])[], lang: Lang): string {
  const { separator, decimal } = FORMATS[lang];
  const write = (cell: Cell): string => {
    if (cell === null) return "";
    if (typeof cell === "string") return writeText(cell);
    if (typeof cell === "number") return String(cell);
    return writeCents(cell.cents, decimal);
  };
  const lines = rows.map((row) => `${row.map(write).join(separator)}\r\n`);
  return BOM + lines.join("");
}

function writeText(text: string): string {
  const safe = FORMULA.test(text) ? `'${text}` : text;
  return NEEDS_QUOTES.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

function writeCents(cents: number, decimal: string): string {
  const digits = String(Math.abs(cents)).padStart(3, "0");
  const sign = cents < 0 ? "-" : "";
  return `${sign}${digits.slice(0, -2)}${decimal}${digits.slice(-2)}`;
}
