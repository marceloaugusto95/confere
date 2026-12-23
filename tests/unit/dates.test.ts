import { describe, expect, it } from "vitest";
import { addDays, daysBetween, nextBusinessDay } from "@/lib/dates";

describe("dates", () => {
  it("counts days across months", () => {
    expect(addDays("2026-10-30", 3)).toBe("2026-11-02");
    expect(addDays("2026-11-02", -3)).toBe("2026-10-30");
    expect(daysBetween("2026-10-30", "2026-11-02")).toBe(3);
    expect(daysBetween("2026-11-02", "2026-10-30")).toBe(-3);
  });

  it("finds the next day on which banks work", () => {
    expect(nextBusinessDay("2026-11-10")).toBe("2026-11-11");
    // Friday, then a weekend.
    expect(nextBusinessDay("2026-11-13")).toBe("2026-11-16");
    // Friday, a weekend and the holiday of November 2.
    expect(nextBusinessDay("2026-10-30")).toBe("2026-11-03");
    // Thursday, the holiday of November 20 and a weekend.
    expect(nextBusinessDay("2026-11-19")).toBe("2026-11-23");
  });
});
