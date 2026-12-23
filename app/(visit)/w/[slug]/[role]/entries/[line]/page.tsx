import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { reopen } from "@/app/actions";
import { Events } from "@/components/area/events";
import { Frame, OnlyFor } from "@/components/area/frame";
import { EntryLine } from "@/components/area/lines";
import { News } from "@/components/area/news";
import { PageLink } from "@/components/area/page-link";
import { Title } from "@/components/area/title";
import { Submit } from "@/components/submit";
import { MAX_NOTE } from "@/lib/decisions";
import type { Sale } from "@/lib/engine/types";
import { readFilters, toQuery } from "@/lib/filters";
import { formatDay, formatNumber } from "@/lib/format";
import { formatAmount, formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { type EntryStory, getEntry, queueReasonOf } from "@/lib/queries";
import { look, readReconciled, readVisit, type Visit } from "@/lib/visit";

type Props = PageProps<"/w/[slug]/[role]/entries/[line]">;

const LINK =
  "relative font-semibold text-stamp underline underline-offset-4 hover:text-press";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t, lang } = await readVisit(params);
  const { line } = readFilters(await params);
  return { title: line ? t.entry.title(formatNumber(line, lang)) : undefined };
}

export default async function EntryPage({ params, searchParams }: Props) {
  const visit = await readReconciled(params);
  const { line } = readFilters(await params);
  const { done, problem } = readFilters(await searchParams);
  if (!line) notFound();
  const { counts, entry } = await look(visit, async (client) => ({
    entry: await getEntry(client, line),
  }));
  if (!entry) notFound();

  const { t, lang, base, area, role } = visit;
  const isSettled = entry.status === "settled";
  return (
    <Frame
      visit={visit}
      page="entries"
      counts={counts}
      path={`/entries/${line}`}
    >
      <p className="mb-2">
        <PageLink href={`${base}/entries`} className={LINK}>
          {t.entry.back}
        </PageLink>
      </p>
      <Title moment={entry.status}>
        {t.entry.title(formatNumber(line, lang))}
      </Title>
      <News visit={visit} problem={problem} done={done ? entry : null} />
      <EntryLine visit={visit} entry={entry} />
      <Part title={t.entry.result}>
        <Outcome visit={visit} entry={entry} />
      </Part>
      {entry.sales.length > 0 && (
        <Part title={t.entry.sales(entry.sales.length)}>
          <Sales visit={visit} sales={entry.sales} />
        </Part>
      )}
      <Part title={t.entry.history}>
        {entry.events.length > 0 ? (
          <Events visit={visit} events={entry.events} />
        ) : (
          <p className="text-soft">{t.entry.noHistory}</p>
        )}
      </Part>
      {isSettled && (
        <Part title={t.entry.reopen}>
          {can(role, "reopen") ? (
            <form
              action={reopen.bind(null, area.slug, role)}
              className="flex max-w-2xl flex-wrap items-end gap-3"
            >
              <input type="hidden" name="line" value={line} />
              <label className="min-w-0 grow">
                <span className="text-sm text-soft">{t.entry.reopenHint}</span>
                <input
                  type="text"
                  name="note"
                  required
                  maxLength={MAX_NOTE}
                  className="block min-h-11 w-full border border-edge bg-paper px-3"
                />
              </label>
              <Submit look="quiet" busy={t.review.saving}>
                {t.entry.toReopen}
              </Submit>
            </form>
          ) : (
            <OnlyFor
              visit={visit}
              allowed="manager"
              path={`/entries/${line}`}
            />
          )}
        </Part>
      )}
    </Frame>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-3 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** Who settled the entry, how, and whether it is right. */
function Outcome({ visit, entry }: { visit: Visit; entry: EntryStory }) {
  const { t, lang, base } = visit;
  const { status, rule, notSale, decidedBy, approvedBy, isRight, line } = entry;
  if (status === "review") {
    const reason = t.reasons[queueReasonOf(entry)];
    return (
      <div className="space-y-1">
        <p className="font-semibold text-pencil">{t.entry.review}</p>
        <p>
          {reason.label}. {reason.why}
        </p>
        <p>
          <PageLink
            href={`${base}/review${toQuery({ line })}`}
            className={LINK}
          >
            {t.entry.toReview}
          </PageLink>
        </p>
      </div>
    );
  }
  const people = [
    decidedBy === "system" ? t.entry.bySystem : t.entry.byPerson,
    status === "waiting" && t.entry.waiting,
    approvedBy && t.entry.approvedBy,
  ].filter(Boolean);
  return (
    <div className="space-y-1">
      <p className="font-semibold">{people.join(". ")}.</p>
      {rule && (
        <p>
          {t.rules[rule].label}. {t.rules[rule].why}
        </p>
      )}
      {notSale && <p>{t.notSales[notSale]}.</p>}
      {decidedBy === "analyst" && entry.differenceCents !== 0 && (
        <p>
          {t.entry.difference(
            formatMoney(Math.abs(entry.differenceCents), lang),
          )}
        </p>
      )}
      <p className={isRight ? "text-stamp" : "font-semibold text-pencil"}>
        {isRight ? t.entry.isRight : t.entry.isWrong}
      </p>
    </div>
  );
}

function Sales({ visit: { t, lang }, sales }: { visit: Visit; sales: Sale[] }) {
  const { order, date, customer, cents, fee } = t.entry.columns;
  const hasFees = sales.some(({ feeCents }) => feeCents > 0);
  const titles = [order, date, customer, cents, ...(hasFees ? [fee] : [])];
  return (
    <div
      className="bleed max-h-[34rem] overflow-auto"
      tabIndex={0}
      role="group"
      aria-label={t.entry.sales(sales.length)}
    >
      <table className="w-full text-sm sm:text-base">
        <thead>
          <tr className="text-left text-sm text-soft">
            {titles.map((title) => (
              <th
                key={title}
                scope="col"
                className={`px-2 pb-2 font-normal first:pl-(--gutter) last:pr-(--gutter) ${title === cents || title === fee ? "text-right" : ""}`}
              >
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="bars [&_td]:px-2 [&_td]:py-1.5 [&_td:first-child]:pl-(--gutter) [&_td:last-child]:pr-(--gutter)">
          {sales.map((sale) => (
            <tr key={sale.number}>
              <td className="font-mono">{sale.number}</td>
              <td className="font-mono whitespace-nowrap">
                {formatDay(sale.date, lang)}
              </td>
              <td>{sale.customer}</td>
              <td className="text-right font-mono">
                {formatAmount(sale.cents, lang)}
              </td>
              {hasFees && (
                <td className="text-right font-mono">
                  {formatAmount(sale.feeCents, lang)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
