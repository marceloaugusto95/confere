import { PageLink } from "@/components/area/page-link";
import { type Filters, REASONS, toQuery } from "@/lib/filters";
import { formatDay, formatNumber } from "@/lib/format";
import { formatAmount } from "@/lib/money";
import type { Queue } from "@/lib/queries";
import type { Visit } from "@/lib/visit";

type Props = {
  visit: Visit;
  queue: Queue;
  reason: Filters["reason"];
  /** The case that is on the page. */
  line: number | null;
};

/** What is left to decide. It can be narrowed to one reason, because equal doubts go faster together. */
export function QueueList({ visit, queue, reason, line }: Props) {
  const { t, lang, base } = visit;
  const address = (query: Partial<Filters>) =>
    `${base}/review${toQuery(query)}`;
  const filters = [
    { wanted: null, label: t.review.all, count: queue.total },
    ...REASONS.map((wanted) => ({
      wanted,
      label: t.reasons[wanted].label,
      count: queue.counts[wanted] ?? 0,
    })),
  ].filter(({ wanted, count }) => count > 0 || wanted === reason);
  return (
    <aside aria-labelledby="queue">
      <h2 id="queue" className="mb-3 text-xl font-semibold">
        {t.review.queue}
      </h2>
      <nav aria-label={t.review.reasons}>
        <ul>
          {filters.map(({ wanted, label, count }) => (
            <li key={label}>
              <PageLink
                href={address({ reason: wanted })}
                aria-current={wanted === reason ? "true" : undefined}
                className="relative flex items-baseline justify-between gap-3 border-l-4 border-rule py-1 pl-3 hover:border-edge aria-[current]:border-stamp aria-[current]:font-semibold"
              >
                {label}
                <span className="font-mono text-sm">
                  {formatNumber(count, lang)}
                </span>
              </PageLink>
            </li>
          ))}
        </ul>
      </nav>
      {queue.cases.length > 0 && (
        <ol className="bars mt-5 max-h-[34rem] overflow-y-auto border-y border-rule">
          {queue.cases.map((entry) => (
            <li key={entry.line}>
              <PageLink
                href={address({ reason, line: entry.line })}
                aria-current={entry.line === line ? "true" : undefined}
                className="relative block border-l-4 border-transparent px-2 py-1.5 font-mono text-xs hover:border-edge aria-[current]:border-stamp aria-[current]:font-semibold"
              >
                <span className="flex justify-between gap-3 text-soft">
                  <span>
                    {formatNumber(entry.line, lang)} ·{" "}
                    {formatDay(entry.date, lang)}
                  </span>
                  <span className="text-ink">
                    {formatAmount(entry.cents, lang)}
                  </span>
                </span>
                <span className="block truncate">{entry.memo}</span>
              </PageLink>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
