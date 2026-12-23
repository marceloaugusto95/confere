import type { Reconciliation } from "@/lib/engine/reconcile";
import type { Entry, NotSale } from "@/lib/engine/types";
import type { Sample } from "@/lib/sample/build";

/** What was decided about an entry, by the system or by a person. */
export type Outcome = { sales: readonly number[]; notSale: NotSale | null };

export type Score = {
  settled: number;
  /** The entries whose outcome is not in the answer key. */
  wrong: number[];
  wrongCents: number;
  doubts: number;
};

/**
 * Compares outcomes with the answer key. Two equal sales of the same customer
 * can trade places, because that changes nothing for anybody. All else is wrong.
 */
export function readAnswers({ sales, answers }: Sample) {
  const byNumber = new Map(sales.map((sale) => [sale.number, sale]));
  const describe = (numbers: readonly number[]) =>
    numbers
      .map((number) => {
        const sale = byNumber.get(number);
        return `${sale?.customerId} ${sale?.cents}`;
      })
      .sort()
      .join();

  return (fitId: string, outcome: Outcome): boolean => {
    const answer = answers.get(fitId);
    if (!answer) return false;
    if ("notSale" in answer) return outcome.notSale === answer.notSale;
    return (
      outcome.notSale === null &&
      describe(outcome.sales) === describe(answer.sales)
    );
  };
}

export function score(
  { settled, doubts }: Reconciliation,
  entries: readonly Entry[],
  sample: Sample,
): Score {
  const agrees = readAnswers(sample);
  const wrong = settled
    .map(({ line, sales, notSale }) => ({
      entry: entries[line - 1]!,
      outcome: { sales: sales.map(({ number }) => number), notSale },
    }))
    .filter(({ entry, outcome }) => !agrees(entry.fitId, outcome))
    .map(({ entry }) => entry);
  return {
    settled: settled.length,
    wrong: wrong.map(({ line }) => line),
    wrongCents: wrong.reduce((sum, { cents }) => sum + Math.abs(cents), 0),
    doubts: doubts.length,
  };
}
