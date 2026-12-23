import type { Metadata } from "next";
import Form from "next/form";
import { Frame } from "@/components/area/frame";
import { PageLink } from "@/components/area/page-link";
import { Pagination } from "@/components/area/pagination";
import { Title } from "@/components/area/title";
import { Submit } from "@/components/submit";
import { readFilters, RULES, SITUATIONS, toQuery } from "@/lib/filters";
import { formatDay, formatNumber } from "@/lib/format";
import type { Dictionary } from "@/lib/i18n";
import { formatAmount } from "@/lib/money";
import { type EntryState, listEntries } from "@/lib/queries";
import { look, readReconciled, readVisit, type Visit } from "@/lib/visit";

type Props = PageProps<"/w/[slug]/[role]/entries">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t } = await readVisit(params);
  return { title: t.entries.title };
}

export default async function EntriesPage({ params, searchParams }: Props) {
  const visit = await readReconciled(params);
  const filters = readFilters(await searchParams);
  const { counts, list } = await look(visit, async (client) => ({
    list: await listEntries(client, filters),
  }));

  const { t, lang, base } = visit;
  const { q, show } = filters;
  const isFiltered = q !== "" || show !== null;
  return (
    <Frame
      visit={visit}
      page="entries"
      counts={counts}
      path={`/entries${toQuery(filters)}`}
    >
      <Title>{t.entries.title}</Title>
      <Form
        action={`${base}/entries`}
        prefetch={false}
        role="search"
        className="flex flex-wrap items-end gap-3"
      >
        <label className="min-w-0 grow sm:max-w-sm">
          <span className="text-sm text-soft">{t.entries.search}</span>
          <input
            type="search"
            name="q"
            defaultValue={q}
            className="block min-h-11 w-full border border-edge bg-paper px-3"
          />
        </label>
        <label className="min-w-0 grow sm:grow-0">
          <span className="text-sm text-soft">{t.entries.show}</span>
          <select
            name="show"
            defaultValue={show ?? ""}
            className="block min-h-11 w-full border border-edge bg-paper px-3"
          >
            <option value="">{t.entries.all}</option>
            <optgroup label={t.entries.bySituation}>
              {SITUATIONS.map((name) => (
                <option key={name} value={name}>
                  {t.entries.situations[name]}
                </option>
              ))}
            </optgroup>
            <optgroup label={t.entries.byRule}>
              {RULES.map((name) => (
                <option key={name} value={name}>
                  {t.rules[name].label}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <Submit look="quiet" busy={t.entries.apply}>
          {t.entries.apply}
        </Submit>
      </Form>
      <div className="mt-4 mb-3 flex flex-wrap items-baseline gap-x-4">
        <p role="status" className="text-soft">
          {list.total === 0
            ? t.entries.none
            : t.entries.count(formatNumber(list.total, lang), list.total)}
        </p>
        {isFiltered && (
          // A full page load, so the fields of the form start again too.
          <a
            href={`${base}/entries`}
            className="py-1 font-semibold text-stamp underline underline-offset-4 hover:text-press"
          >
            {t.entries.clear}
          </a>
        )}
      </div>
      {list.total > 0 && <Table visit={visit} entries={list.items} />}
      <Pagination
        visit={visit}
        list={list}
        addressOf={(page) => `${base}/entries${toQuery({ q, show, page })}`}
      />
    </Frame>
  );
}

type TableProps = { visit: Visit; entries: EntryState[] };

/** On a phone each row becomes a small grid. The roles keep it a table for screen readers. */
function Table({ visit: { t, lang, base }, entries }: TableProps) {
  const { line, date, memo, cents, result } = t.entries.columns;
  return (
    <div className="bleed">
      <table role="table" className="block w-full md:table">
        <thead
          role="rowgroup"
          className="sr-only md:not-sr-only md:table-header-group"
        >
          <tr role="row" className="text-left text-sm text-soft">
            {[line, date, memo, result, cents].map((name) => (
              <th
                key={name}
                role="columnheader"
                scope="col"
                className="px-3 pb-2 font-normal first:pl-(--gutter) last:pr-(--gutter) last:text-right"
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="bars block md:table-row-group">
          {entries.map((entry) => (
            <tr
              key={entry.line}
              role="row"
              className="inset grid grid-cols-[auto_auto_1fr_auto] gap-x-2 py-2 md:table-row [&>*]:md:px-3 [&>*]:md:py-2"
            >
              <td
                role="cell"
                className="order-3 text-sm text-soft md:pl-(--gutter)! md:font-mono"
              >
                {formatNumber(entry.line, lang)}
              </td>
              <td
                role="cell"
                className="order-4 text-sm whitespace-nowrap text-soft md:font-mono"
              >
                {formatDay(entry.date, lang)}
              </td>
              <td role="cell" className="order-1 col-span-3 min-w-0">
                <PageLink
                  href={`${base}/entries/${entry.line}`}
                  className="relative inline-block font-mono text-sm break-words underline decoration-edge underline-offset-4 hover:text-stamp"
                >
                  {entry.memo}
                </PageLink>
              </td>
              <td
                role="cell"
                className="order-5 col-span-2 text-right text-sm md:text-left"
              >
                {entry.isRight === false && (
                  <strong className="font-semibold text-pencil">
                    {t.entries.wrong}:{" "}
                  </strong>
                )}
                {resultOf(entry, t)}
              </td>
              <td
                role="cell"
                className="order-2 text-right font-mono text-sm font-semibold md:pr-(--gutter)!"
              >
                {formatAmount(entry.cents, lang)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function resultOf(entry: EntryState, t: Dictionary): string {
  if (entry.status === "review") return t.entries.situations.review;
  if (entry.status === "waiting") return t.entries.situations.waiting;
  if (entry.notSale) return t.notSales[entry.notSale];
  return entry.rule ? t.rules[entry.rule].label : t.entries.situations.people;
}
