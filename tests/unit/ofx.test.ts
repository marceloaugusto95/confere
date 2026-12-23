import { describe, expect, it } from "vitest";
import { OfxError, parseOfx, writeOfx } from "@/lib/ofx";

const statement = (...entries: string[]) => `OFXHEADER:100
DATA:OFXSGML

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKTRANLIST>
<DTSTART>20261101
<DTEND>20261130
${entries.join("\n")}
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

const entry = (fields: Record<string, string> = {}) => {
  const all: Record<string, string> = {
    TRNTYPE: "CREDIT",
    DTPOSTED: "20261103",
    TRNAMT: "129.90",
    FITID: "a1",
    MEMO: "PIX RECEBIDO ANA LIMA",
    ...fields,
  };
  const lines = Object.entries(all).map(([tag, value]) => `<${tag}>${value}`);
  return ["<STMTTRN>", ...lines, "</STMTTRN>"].join("\n");
};

const problemOf = (text: string) => {
  try {
    parseOfx(text);
  } catch (error) {
    if (error instanceof OfxError) return [error.code, error.line];
    throw error;
  }
  return "no problem";
};

describe("parseOfx", () => {
  it("reads the entries in the order of the file", () => {
    const text = statement(
      entry(),
      entry({
        FITID: "a2",
        DTPOSTED: "20261104",
        TRNAMT: "-8.90",
        MEMO: "TARIFA PIX",
      }),
    );
    expect(parseOfx(text)).toEqual([
      {
        line: 1,
        fitId: "a1",
        date: "2026-11-03",
        cents: 12990,
        memo: "PIX RECEBIDO ANA LIMA",
      },
      {
        line: 2,
        fitId: "a2",
        date: "2026-11-04",
        cents: -890,
        memo: "TARIFA PIX",
      },
    ]);
  });

  it("reads the newer format, with closing tags and everything on one line", () => {
    const text = `<?xml version="1.0"?><OFX><BANKTRANLIST><STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261103</DTPOSTED><TRNAMT>10.00</TRNAMT><FITID>x</FITID><MEMO>PIX</MEMO></STMTTRN><STMTTRN><DTPOSTED>20261103</DTPOSTED><TRNAMT>5</TRNAMT><FITID>y</FITID><MEMO>PIX</MEMO></STMTTRN></BANKTRANLIST></OFX>`;
    expect(parseOfx(text).map(({ fitId, cents }) => [fitId, cents])).toEqual([
      ["x", 1000],
      ["y", 500],
    ]);
  });

  it("reads Windows line endings and entries that are never closed", () => {
    const text = statement(entry(), entry({ FITID: "a2" }))
      .replaceAll("</STMTTRN>\n", "")
      .replaceAll("\n", "\r\n");
    expect(parseOfx(text).map(({ fitId, memo }) => [fitId, memo])).toEqual([
      ["a1", "PIX RECEBIDO ANA LIMA"],
      ["a2", "PIX RECEBIDO ANA LIMA"],
    ]);
  });

  it("keeps the day that the bank wrote, whatever the time zone", () => {
    const text = statement(entry({ DTPOSTED: "20261103235959[-3:BRT]" }));
    expect(parseOfx(text)[0]!.date).toBe("2026-11-03");
  });

  it.each([
    ["1234.56", 123456],
    ["1234,56", 123456],
    ["+0.5", 50],
    ["-0,05", -5],
    ["7", 700],
    // 0.29 * 100 is 28.999999999999996.
    ["0.29", 29],
    ["4.35", 435],
  ])("reads the amount %s", (text, cents) => {
    expect(parseOfx(statement(entry({ TRNAMT: text })))[0]!.cents).toBe(cents);
  });

  it("reads escaped characters once", () => {
    const text = statement(entry({ MEMO: "CASA &amp; CIA  &lt;&amp;lt;&gt;" }));
    expect(parseOfx(text)[0]!.memo).toBe("CASA & CIA <&lt;>");
  });

  it("uses the name when there is no memo", () => {
    const text = statement(entry({ NAME: "ANA LIMA" })).replace(/<MEMO>.*/, "");
    expect(parseOfx(text)[0]!.memo).toBe("ANA LIMA");
  });

  it("says what is wrong with a broken file, and where", () => {
    expect(problemOf("")).toEqual(["not_ofx", null]);
    expect(problemOf("date;amount\n2026-11-03;10")).toEqual(["not_ofx", null]);
    expect(problemOf(statement())).toEqual(["no_entries", null]);
    expect(problemOf(statement(entry(), entry()))).toEqual(["repeated_id", 2]);
  });

  it.each([
    ["a missing amount", { TRNAMT: "" }],
    ["a zero", { TRNAMT: "0.00" }],
    ["a thousands separator", { TRNAMT: "1.234,56" }],
    ["three decimals", { TRNAMT: "10.005" }],
    ["an amount that is not a number", { TRNAMT: "ten" }],
    ["an amount beyond what the database holds", { TRNAMT: "99999999999" }],
    ["a day that does not exist", { DTPOSTED: "20261131" }],
    ["a date in another format", { DTPOSTED: "03/11/2026" }],
    ["no identifier", { FITID: "" }],
  ])("refuses an entry with %s", (_, fields) => {
    const text = statement(entry({ FITID: "a0" }), entry(fields));
    expect(problemOf(text)).toEqual(["bad_entry", 2]);
  });
});

describe("writeOfx", () => {
  it("writes a statement that reads back the same", () => {
    const entries = parseOfx(
      statement(
        entry({ MEMO: "CASA &amp; CIA" }),
        entry({ FITID: "a2", TRNAMT: "-1000.05", DTPOSTED: "20261130" }),
      ),
    );
    const text = writeOfx(entries);
    expect(parseOfx(text)).toEqual(entries);
    expect(text).toContain("<TRNAMT>-1000.05\r\n");
    expect(text).toContain("<TRNTYPE>DEBIT\r\n");
    expect(text).toMatch(/^OFXHEADER:100\r\n/);
  });
});
