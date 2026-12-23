import { describe, expect, it } from "vitest";
import {
  formatDay,
  formatMoment,
  formatNumber,
  formatShare,
  formatSize,
  hoursUntil,
} from "@/lib/format";

/** Intl uses spaces that do not break the line. */
const spaces = (text: string) => text.replace(/\s/g, " ");

describe("format", () => {
  it("writes days without moving them to another time zone", () => {
    expect(formatDay("2026-11-01", "en")).toBe("Nov 1");
    expect(formatDay("2026-11-01", "pt")).toBe("01/11");
  });

  it("writes moments in the time of the shop", () => {
    const at = new Date("2026-12-23T01:05:00Z");
    expect(spaces(formatMoment(at, "en"))).toBe("Dec 22, 22:05");
    expect(spaces(formatMoment(at, "pt"))).toBe("22/12, 22:05");
  });

  it("writes numbers", () => {
    expect(formatNumber(4842, "en")).toBe("4,842");
    expect(formatNumber(4842, "pt")).toBe("4.842");
    expect(spaces(formatSize(712_704, "en"))).toBe("696 KB");
    expect(spaces(formatSize(712_704, "pt"))).toBe("696 KB");
  });

  it("never rounds a share up to everything", () => {
    expect(formatShare(4842, 5000, "en")).toBe("96.8%");
    expect(formatShare(4842, 5000, "pt")).toBe("96,8%");
    expect(formatShare(4999, 5000, "en")).toBe("99.9%");
    expect(formatShare(5000, 5000, "en")).toBe("100%");
    expect(formatShare(0, 0, "en")).toBe("0%");
  });

  it("counts the hours that are left", () => {
    const now = new Date("2026-12-23T10:00:00Z");
    expect(hoursUntil(new Date("2026-12-24T09:59:00Z"), now)).toBe(24);
    expect(hoursUntil(new Date("2026-12-23T10:01:00Z"), now)).toBe(1);
  });
});
