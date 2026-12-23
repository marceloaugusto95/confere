import { PageLink } from "@/components/area/page-link";
import { formatMoment, formatNumber } from "@/lib/format";
import { formatAmount } from "@/lib/money";
import type { HistoryEvent, HistoryLine } from "@/lib/queries";
import type { Visit } from "@/lib/visit";

type Props = { visit: Visit; events: (HistoryEvent | HistoryLine)[] };

/** Who did what, and when. */
export function Events({ visit, events }: Props) {
  const { t, lang, base } = visit;
  return (
    <ol className="divide-y divide-rule border-y border-rule">
      {events.map((event) => (
        <li
          key={event.id}
          className="grid gap-x-4 py-3 sm:grid-cols-[8.5rem_1fr]"
        >
          <time
            dateTime={event.at.toISOString()}
            className="font-mono text-sm leading-6 text-soft"
          >
            {formatMoment(event.at, lang)}
          </time>
          <div className="min-w-0">
            {"memo" in event && event.line && (
              <p className="flex flex-wrap gap-x-4">
                <PageLink
                  href={`${base}/entries/${event.line}`}
                  className="relative font-semibold text-stamp underline underline-offset-4 hover:text-press"
                >
                  {t.history.entry(formatNumber(event.line, lang))}
                </PageLink>
                <span className="font-mono text-sm leading-6 break-words text-soft">
                  {event.memo} {formatAmount(event.cents!, lang)}
                </span>
              </p>
            )}
            <p>
              <span className="font-semibold">
                {event.actor === "system"
                  ? t.history.system
                  : t.area.people[event.actor].name}
              </span>{" "}
              {tell(visit, event)}
              {event.details.note && ": "}
              {event.details.note && (
                <q className="break-words whitespace-pre-line">
                  {event.details.note}
                </q>
              )}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function tell({ t, lang }: Visit, { action, details }: HistoryEvent): string {
  const { sales = [], notSale, settled = 0, doubts = 0 } = details;
  if (action === "reconciled") {
    return t.history.reconciled(
      formatNumber(settled, lang),
      formatNumber(doubts, lang),
    );
  }
  if (action !== "decided") return t.history[action];
  return notSale
    ? t.history.notSale(t.notSales[notSale])
    : t.history.matched(t.sale.orders(sales.map(String)));
}
