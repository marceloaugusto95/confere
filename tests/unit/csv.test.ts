import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";

const BOM = "\uFEFF";

describe("toCsv", () => {
  it("writes numbers as each language does", () => {
    const rows = [
      ["line", "amount"],
      [1, { cents: -123_456 }],
      [2, { cents: 5 }],
      [3, null],
    ];
    expect(toCsv(rows, "en")).toBe(
      `${BOM}line,amount\r\n1,-1234.56\r\n2,0.05\r\n3,\r\n`,
    );
    expect(toCsv(rows, "pt")).toBe(
      `${BOM}line;amount\r\n1;-1234,56\r\n2;0,05\r\n3;\r\n`,
    );
  });

  it("quotes what would break the columns", () => {
    const rows = [['say "hi"', "a,b", "a;b", "two\nlines", "José"]];
    expect(toCsv(rows, "en")).toBe(
      `${BOM}"say ""hi""","a,b","a;b","two\nlines",José\r\n`,
    );
  });

  it.each(["=1+1", "+1", "-1", "@SUM(A1)", "\t=1", "\r=1"])(
    "does not let %j become a formula",
    (text) => {
      const [cell] = toCsv([[text]], "en")
        .slice(1)
        .split("\r\n");
      expect(cell!.replace(/^"/, "")).toMatch(/^'/);
    },
  );
});
