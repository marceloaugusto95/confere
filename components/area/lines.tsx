import type { Entry, Sale } from "@/lib/engine/types";
import { formatDay } from "@/lib/format";
import { formatAmount } from "@/lib/money";
import type { Visit } from "@/lib/visit";

/** The day, what it is and how much. Entries and sales share the columns, so one amount is below the other. */
const COLUMNS =
  "grid grid-cols-[1fr_auto] items-baseline gap-x-4 sm:grid-cols-[4rem_1fr_auto]";
/** What goes below a line starts where its text does. */
export const BELOW = "sm:ml-20";

type EntryLineProps = { visit: Visit; entry: Entry };

/** An entry as the bank printed it. */
export function EntryLine({ visit: { lang }, entry }: EntryLineProps) {
  return (
    <p className={`bleed inset ${COLUMNS} bg-bar py-3 font-mono sm:text-lg`}>
      <span className="col-span-2 text-sm text-soft sm:col-span-1">
        {formatDay(entry.date, lang)}
      </span>
      <span className="min-w-0 font-semibold break-words">{entry.memo}</span>
      <span className="font-semibold">{formatAmount(entry.cents, lang)}</span>
    </p>
  );
}

type SaleLinesProps = { visit: Visit; sales: Sale[] };

/** What was sold, to put side by side with an entry. */
export function SaleLines({ visit, sales }: SaleLinesProps) {
  const { t, lang } = visit;
  if (sales[0]!.method === "card") {
    return <DepositLine visit={visit} sales={sales} />;
  }
  return (
    <ul className="space-y-2">
      {sales.map((sale) => (
        <li key={sale.number} className={COLUMNS}>
          <span className="col-span-2 font-mono text-sm text-soft sm:col-span-1">
            {formatDay(sale.date, lang)}
          </span>
          <span className="min-w-0">
            <span className="font-semibold">{sale.customer}</span>{" "}
            <span className="inline-block text-sm text-soft">
              {[
                t.sale.order(sale.number),
                t.sale.methods[sale.method],
                sale.dueDate && t.evidence.due(formatDay(sale.dueDate, lang)),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
          <span className="font-mono sm:text-lg">
            {formatAmount(sale.cents, lang)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The processor deposits all the card sales of a day at once, without its fees. */
function DepositLine({ visit: { t, lang }, sales }: SaleLinesProps) {
  const cents = sales.reduce((sum, sale) => sum + sale.cents, 0);
  const fees = sales.reduce((sum, sale) => sum + sale.feeCents, 0);
  return (
    <div className={COLUMNS}>
      <span className="col-span-2 font-mono text-sm text-soft sm:col-span-1">
        {formatDay(sales[0]!.depositDate!, lang)}
      </span>
      <div className="min-w-0">
        <p className="font-semibold">
          {t.sale.cards(capitalize(sales[0]!.acquirer!))}
        </p>
        <details className="text-sm text-soft">
          <summary className="cursor-pointer py-1">
            {t.sale.group(sales.length)}, {formatAmount(cents, lang)}{" "}
            {t.sale.fees(formatAmount(fees, lang))}
          </summary>
          <ul className="max-h-60 overflow-y-auto pr-2">
            {sales.map((sale) => (
              <li key={sale.number} className="flex gap-3">
                <span className="flex-1">
                  {sale.number} {sale.customer}
                </span>
                <span className="font-mono">
                  {formatAmount(sale.cents, lang)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </div>
      <span className="font-mono sm:text-lg">
        {formatAmount(cents - fees, lang)}
      </span>
    </div>
  );
}

/** The bank writes everything in capital letters. */
function capitalize(name: string): string {
  return name.charAt(0) + name.slice(1).toLowerCase();
}
