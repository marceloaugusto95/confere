import { Stamp } from "@/components/stamp";
import type { Filters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import type { EntryStory } from "@/lib/queries";
import type { Visit } from "@/lib/visit";

type Props = {
  visit: Visit;
  problem: Filters["problem"];
  /** The entry that was just changed. */
  done: EntryStory | null;
};

/**
 * What the last change did. The region stays on the page even when empty: a
 * screen reader only announces what changes in a region it already knows.
 */
export function News({ visit, problem, done }: Props) {
  const isGood = done !== null && done.isRight !== false && !problem;
  return (
    <div role="status" className="not-empty:mb-6">
      {(problem ?? done) && (
        <p
          key={done?.line ?? problem}
          className={`flex flex-wrap items-center gap-x-5 gap-y-2 border-l-4 py-2 pl-4 ${isGood ? "border-stamp" : "border-pencil"}`}
        >
          <span>
            {problem ? visit.t.problems[problem] : tell(visit, done!)}
          </span>
          {isGood && done.status === "settled" && <Stamp className="text-sm" />}
        </p>
      )}
    </div>
  );
}

function tell({ t, lang, role }: Visit, entry: EntryStory): string {
  const line = formatNumber(entry.line, lang);
  if (entry.status === "review") {
    return role === "manager" ? t.done.returned(line) : t.done.noted(line);
  }
  if (role === "manager") return t.done.approved(line);
  return [
    entry.notSale
      ? t.done.notSale(line, t.notSales[entry.notSale])
      : t.done.matched(
          line,
          t.sale.orders(entry.sales.map(({ number }) => String(number))),
        ),
    entry.isRight ? t.done.right : t.done.wrong,
    entry.status === "waiting" ? t.done.waits : "",
  ]
    .join(" ")
    .trim();
}
