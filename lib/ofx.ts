import type { Entry } from "@/lib/engine/types";

// OFX is what Brazilian banks export. The older version looks like HTML
// without closing tags, and the newer one is XML. This reads both.

export type OfxProblem = "not_ofx" | "no_entries" | "bad_entry" | "repeated_id";

export class OfxError extends Error {
  readonly code: OfxProblem;
  /** Which entry is wrong, counting from 1. */
  readonly line: number | null;

  constructor(code: OfxProblem, line: number | null = null) {
    super(line ? `${code} at entry ${line}` : code);
    this.name = "OfxError";
    this.code = code;
    this.line = line;
  }
}

/** The largest amount that fits in an integer column. */
const MAX_CENTS = 2 ** 31 - 1;

const ESCAPES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": " ",
};

export function parseOfx(text: string): Entry[] {
  if (!/<OFX>/i.test(text)) throw new OfxError("not_ofx");
  const [, ...blocks] = text.split(/<STMTTRN>/i);
  if (blocks.length === 0) throw new OfxError("no_entries");

  const known = new Set<string>();
  return blocks.map((block, index) => {
    const line = index + 1;
    const entry = readEntry(block, line);
    if (!entry) throw new OfxError("bad_entry", line);
    if (known.has(entry.fitId)) throw new OfxError("repeated_id", line);
    known.add(entry.fitId);
    return entry;
  });
}

function readEntry(block: string, line: number): Entry | null {
  const [inside = ""] = block.split(/<\/(?:STMTTRN|BANKTRANLIST)>/i, 1);
  const fields = new Map<string, string>();
  for (const [, tag, value] of inside.matchAll(/<([A-Z\d.]+)>([^<\r\n]*)/gi)) {
    fields.set(tag!.toUpperCase(), readText(value!));
  }
  const field = (tag: string) => fields.get(tag) ?? "";

  const fitId = field("FITID");
  const date = readDay(field("DTPOSTED"));
  const cents = readCents(field("TRNAMT"));
  if (!fitId || !date || !cents) return null;
  return { line, fitId, date, cents, memo: field("MEMO") || field("NAME") };
}

function readText(value: string): string {
  return value
    .replace(/&(?:amp|lt|gt|nbsp);/g, (code) => ESCAPES[code]!)
    .replace(/\s+/g, " ")
    .trim();
}

/** The time and the zone that may follow are left out: the day is what the bank wrote. */
function readDay(value: string): string | null {
  const [, year, month, day] = /^(\d{4})(\d\d)(\d\d)/.exec(value) ?? [];
  const date = `${year}-${month}-${day}`;
  const time = Date.parse(date);
  const exists =
    !Number.isNaN(time) && new Date(time).toISOString().startsWith(date);
  return exists ? date : null;
}

/** Goes from text to whole cents without passing through a fraction. */
function readCents(value: string): number | null {
  const parts = /^([+-]?)(\d+)(?:[.,](\d{1,2}))?$/.exec(value);
  if (!parts) return null;
  const [, sign, units, decimals = ""] = parts;
  const cents = Number(units + decimals.padEnd(2, "0"));
  if (cents > MAX_CENTS) return null;
  return sign === "-" ? -cents : cents;
}

/** The bank and the account are not real. */
export function writeOfx(entries: Omit<Entry, "line">[]): string {
  const compact = (date = "") => date.replaceAll("-", "");
  const total = entries.reduce((sum, { cents }) => sum + cents, 0);
  const lines = [
    "OFXHEADER:100",
    "DATA:OFXSGML",
    "VERSION:102",
    "SECURITY:NONE",
    "ENCODING:USASCII",
    "CHARSET:1252",
    "COMPRESSION:NONE",
    "OLDFILEUID:NONE",
    "NEWFILEUID:NONE",
    "",
    "<OFX>",
    "<BANKMSGSRSV1>",
    "<STMTTRNRS>",
    "<TRNUID>1",
    "<STMTRS>",
    "<CURDEF>BRL",
    "<BANKACCTFROM>",
    "<BANKID>0000",
    "<ACCTID>00000-0",
    "<ACCTTYPE>CHECKING",
    "</BANKACCTFROM>",
    "<BANKTRANLIST>",
    `<DTSTART>${compact(entries[0]?.date)}`,
    `<DTEND>${compact(entries.at(-1)?.date)}`,
    ...entries.flatMap(({ fitId, date, cents, memo }) => [
      "<STMTTRN>",
      `<TRNTYPE>${cents < 0 ? "DEBIT" : "CREDIT"}`,
      `<DTPOSTED>${compact(date)}`,
      `<TRNAMT>${writeCents(cents)}`,
      `<FITID>${fitId}`,
      `<MEMO>${writeText(memo)}`,
      "</STMTTRN>",
    ]),
    "</BANKTRANLIST>",
    "<LEDGERBAL>",
    `<BALAMT>${writeCents(total)}`,
    `<DTASOF>${compact(entries.at(-1)?.date)}`,
    "</LEDGERBAL>",
    "</STMTRS>",
    "</STMTTRNRS>",
    "</BANKMSGSRSV1>",
    "</OFX>",
    "",
  ];
  return lines.join("\r\n");
}

function writeCents(cents: number): string {
  const digits = String(Math.abs(cents)).padStart(3, "0");
  return `${cents < 0 ? "-" : ""}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

function writeText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
