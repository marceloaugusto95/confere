import { describe, expect, it } from "vitest";
import { readFilters, toQuery } from "@/lib/filters";

describe("readFilters", () => {
  it("reads what is in the address", () => {
    expect(
      readFilters({
        q: " maria ",
        show: "late",
        page: "3",
        reason: "no_sale",
        line: "42",
        done: "1234567890",
        problem: "sale_taken",
      }),
    ).toEqual({
      q: "maria",
      show: "late",
      page: 3,
      reason: "no_sale",
      line: 42,
      done: 1_234_567_890,
      problem: "sale_taken",
    });
  });

  it("starts with nothing chosen", () => {
    expect(readFilters({})).toEqual({
      q: "",
      show: null,
      page: 1,
      reason: null,
      line: null,
      done: null,
      problem: null,
    });
  });

  it.each([
    { q: ["a", "b"], show: ["late", "card"], page: ["1", "2"], line: ["1"] },
    { show: "'; drop table", page: "-1", reason: "constructor", line: "1.5" },
    { show: "", page: "1e99", reason: "", line: "99999999999999999999" },
    { show: "x".repeat(5000), page: "NaN", line: "abc", done: "-1" },
    { problem: "<script>", done: "9".repeat(16) },
    { q: "\u0000", page: "0", line: "0" },
  ])("ignores what makes no sense: %j", (address) => {
    expect(readFilters(address)).toEqual(readFilters({}));
  });

  it("cuts a search that is too long", () => {
    expect(readFilters({ q: "x".repeat(5000) }).q).toHaveLength(80);
  });
});

describe("toQuery", () => {
  it("only writes what differs from the start", () => {
    expect(toQuery({})).toBe("");
    expect(toQuery({ q: "", show: null, page: 1, line: null })).toBe("");
    expect(toQuery({ q: "a&b", show: "late", page: 2, line: 7 })).toBe(
      "?q=a%26b&show=late&page=2&line=7",
    );
  });

  it("comes back the same", () => {
    const filters = readFilters({ q: "josé +1", reason: "no_sale", page: "9" });
    const address = Object.fromEntries(new URLSearchParams(toQuery(filters)));
    expect(readFilters(address)).toEqual(filters);
  });
});
