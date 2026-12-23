import { describe, expect, it } from "vitest";
import { type Preset, reconcile } from "@/lib/engine/reconcile";
import { parseOfx } from "@/lib/ofx";
import { buildSample } from "@/lib/sample/build";
import { readAnswers, score } from "@/lib/sample/score";

const SEEDS = Array.from({ length: 30 }, (_, index) => 1000 + index * 7919);
const PRESETS: Preset[] = ["strict", "balanced", "loose"];

describe("readAnswers", () => {
  const sample = buildSample(1);
  const entries = parseOfx(sample.statement);
  const agrees = readAnswers(sample);
  const byNumber = new Map(sample.sales.map((sale) => [sale.number, sale]));

  it("agrees with the answer key", () => {
    for (const { fitId } of entries) {
      const answer = sample.answers.get(fitId)!;
      const outcome =
        "sales" in answer
          ? { sales: answer.sales, notSale: null }
          : { sales: [], notSale: answer.notSale };
      expect(agrees(fitId, outcome)).toBe(true);
    }
  });

  it("accepts another equal sale of the same customer, and nothing else", () => {
    const { fitId } = entries.find(({ fitId }) => {
      const answer = sample.answers.get(fitId)!;
      return "sales" in answer && answer.sales.length === 1;
    })!;
    const answer = sample.answers.get(fitId) as { sales: number[] };
    const right = byNumber.get(answer.sales[0]!)!;
    const twin = { ...right, number: 1 };
    const other = sample.sales.find(
      ({ customerId, cents }) =>
        cents === right.cents && customerId !== right.customerId,
    )!;
    const judge = readAnswers({ ...sample, sales: [...sample.sales, twin] });

    expect(judge(fitId, { sales: [1], notSale: null })).toBe(true);
    expect(judge(fitId, { sales: [other.number], notSale: null })).toBe(false);
    expect(judge(fitId, { sales: [1, right.number], notSale: null })).toBe(
      false,
    );
    expect(judge(fitId, { sales: [], notSale: "other" })).toBe(false);
  });
});

describe("30 different months", () => {
  it.each(SEEDS)("seed %i", (seed) => {
    const sample = buildSample(seed);
    const entries = parseOfx(sample.statement);
    const scores = PRESETS.map((preset) => {
      const result = reconcile(entries, sample.sales, preset);

      const lines = [...result.settled, ...result.doubts].map(
        (item) => item.line,
      );
      expect(lines.toSorted((a, b) => a - b)).toEqual(
        entries.map((item) => item.line),
      );
      const used = result.settled.flatMap(({ sales }) => sales);
      expect(new Set(used).size).toBe(used.length);
      for (const { line, sales, notSale, differenceCents } of result.settled) {
        const net = sales.reduce((sum, s) => sum + s.cents - s.feeCents, 0);
        const { cents } = entries[line - 1]!;
        expect(notSale ? 0 : cents - net).toBe(differenceCents);
      }
      return score(result, entries, sample);
    });

    const [strict, balanced, loose] = scores as [Score, Score, Score];
    expect(balanced.settled).toBeGreaterThanOrEqual(4800);
    expect(balanced.wrong.length).toBeLessThanOrEqual(5);
    expect(strict.wrong).toEqual([]);
    expect(strict.settled).toBeLessThan(balanced.settled);
    expect(loose.settled).toBeGreaterThan(balanced.settled);
    expect(loose.wrong.length).toBeGreaterThan(100);
    expect(loose.wrongCents).toBeGreaterThan(balanced.wrongCents);
  });
});

type Score = ReturnType<typeof score>;
