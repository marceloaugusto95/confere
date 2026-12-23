import type { ReactNode } from "react";
import { reconcile } from "@/app/actions";
import { Title } from "@/components/area/title";
import { Submit } from "@/components/submit";
import { formatDay, formatNumber, formatSize } from "@/lib/format";
import { formatAmount } from "@/lib/money";
import { parseOfx } from "@/lib/ofx";
import { buildSample } from "@/lib/sample/build";
import type { Visit } from "@/lib/visit";

const SHOWN = 6;

/** The two files, before anything is matched. */
export function Start({ visit: { t, lang, area, role } }: { visit: Visit }) {
  const { sales, statement } = buildSample(area.seed);
  const entries = parseOfx(statement);
  const number = (value: number) => formatNumber(value, lang);
  const day = (date: string) => formatDay(date, lang);
  const amount = (cents: number) => formatAmount(cents, lang);
  return (
    <div className="pt-6">
      <Title moment="start" lead={t.start.lead}>
        {t.start.title}
      </Title>
      <form action={reconcile.bind(null, area.slug, role)} className="mb-10">
        <Submit
          busy={
            <span className="flex items-center gap-3">
              <span className="feeding h-6 w-10 border border-paper" />
              {t.start.running}
            </span>
          }
          className="px-6 py-3 text-lg"
        >
          {t.start.run(number(entries.length))}
        </Submit>
      </form>
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <Pile
          title={t.start.statement}
          note={t.start.entriesOf(
            number(entries.length),
            formatSize(statement.length, lang),
          )}
          more={
            <>
              {t.start.more(number(entries.length - SHOWN))} ·{" "}
              <a
                href={`/w/${area.slug}/statement.ofx`}
                download
                className="inline-block text-stamp underline underline-offset-4 hover:text-press"
              >
                {t.start.download}
              </a>
            </>
          }
          rows={entries.slice(0, SHOWN).map((entry) => ({
            key: entry.line,
            day: day(entry.date),
            text: entry.memo,
            amount: amount(entry.cents),
          }))}
        />
        <Pile
          title={t.start.sales}
          note={t.start.salesOf(number(sales.length))}
          more={t.start.more(number(sales.length - SHOWN))}
          rows={sales.slice(0, SHOWN).map((sale) => ({
            key: sale.number,
            day: day(sale.date),
            text: `${sale.number} ${sale.customer}`,
            amount: amount(sale.cents),
          }))}
        />
      </div>
    </div>
  );
}

type PileProps = {
  title: string;
  note: string;
  more: ReactNode;
  rows: { key: number; day: string; text: string; amount: string }[];
};

function Pile({ title, note, more, rows }: PileProps) {
  return (
    <section>
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="text-soft">{note}</p>
      <ol className="bars mt-3 border-y border-rule font-mono text-sm">
        {rows.map(({ key, day, text, amount }) => (
          <li key={key} className="flex gap-3 px-2 py-1.5">
            <span className="w-[6ch] shrink-0 text-soft">{day}</span>
            <span className="min-w-0 flex-1 truncate">{text}</span>
            <span>{amount}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm leading-6 text-soft">{more}</p>
    </section>
  );
}
