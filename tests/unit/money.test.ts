import { describe, expect, it } from "vitest";
import { formatAmount, formatMoney, parseCents } from "@/lib/money";

/** Intl uses spaces that do not break the line. */
const spaces = (text: string) => text.replace(/\s/g, " ");

describe("formatMoney", () => {
  it.each([
    [123_456, "R$1,234.56", "R$ 1.234,56"],
    [-5, "-R$0.05", "-R$ 0,05"],
    [0, "R$0.00", "R$ 0,00"],
  ])("writes %i cents", (cents, en, pt) => {
    expect(spaces(formatMoney(cents, "en"))).toBe(en);
    expect(spaces(formatMoney(cents, "pt"))).toBe(pt);
  });

  it("writes columns of numbers without the currency", () => {
    expect(formatAmount(-123_456, "en")).toBe("-1,234.56");
    expect(formatAmount(-123_456, "pt")).toBe("-1.234,56");
  });
});

describe("parseCents", () => {
  it.each([
    ["129,90", 12_990],
    ["129.90", 12_990],
    ["R$ 1.299,00", 129_900],
    ["1,299.00", 129_900],
    ["1.299", 129_900],
    ["1299", 129_900],
    ["129,9", 12_990],
    ["-35", -3_500],
    [" 0,05 ", 5],
  ])("reads %j", (text, cents) => {
    expect(parseCents(text)).toBe(cents);
  });

  it.each(["", "abc", "12a", "1,2,3", "1.2345", "--5", "99999999999999"])(
    "does not read %j",
    (text) => {
      expect(parseCents(text)).toBeNull();
    },
  );
});
