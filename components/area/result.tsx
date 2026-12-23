import type { ReactNode } from "react";
import { PageLink } from "@/components/area/page-link";
import { Title } from "@/components/area/title";
import { Stamp } from "@/components/stamp";
import type { Preset } from "@/lib/engine/reconcile";
import { formatNumber, formatShare } from "@/lib/format";
import type { Report } from "@/lib/import";
import { formatAmount, formatMoney } from "@/lib/money";
import type { Overview, Proof } from "@/lib/queries";
import type { Visit } from "@/lib/visit";

type Props = { visit: Visit; report: Report; overview: Overview };

/** What the reconciliation did, and the proof that no cent was lost. */
export function Result({ visit, report, overview }: Props) {
  const { t, lang, base } = visit;
  const { system, people, review, waiting, open, proof } = overview;
  const number = (value: number) => formatNumber(value, lang);
  const total = report.statement.entries;
  return (
    <>
      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[6fr_7fr]">
        <div>
          <Title moment="result">{t.overview.title}</Title>
          <p
            aria-hidden
            className="font-dots text-[clamp(4.5rem,17vw,7.5rem)] leading-[0.8] font-black tracking-[-0.06em] text-stamp"
            style={{ fontVariationSettings: '"ROND" 100' }}
          >
            {formatShare(system.settled, total, lang)}
          </p>
          <p className="mt-5 text-xl font-semibold">
            {t.overview.settled(number(system.settled), number(total))}
          </p>
          <p className="mt-1">
            {system.wrong === 0
              ? t.overview.allRight
              : t.overview.wrong(system.wrong)}{" "}
            {system.wrong + people.wrong > 0 && (
              <Go href={`${base}/entries?show=wrong`}>{t.overview.seeWrong}</Go>
            )}
          </p>
          <ul className="mt-6 divide-y divide-rule border-y border-rule">
            <Waiting
              text={t.overview.review(review)}
              link={t.overview.toReview}
              href={review > 0 ? `${base}/review` : null}
            />
            <Waiting
              text={t.overview.approvals(waiting)}
              link={t.overview.toApprovals}
              href={waiting > 0 ? `${base}/approvals` : null}
            />
          </ul>
          <div className="mt-4 space-y-1 text-sm text-soft">
            {people.settled > 0 && (
              <p>{t.overview.people(people.settled, people.wrong)}</p>
            )}
            <p>{t.overview.open(open.count, formatMoney(open.cents, lang))}</p>
            <p>
              {t.overview.time(
                number(report.ms.read),
                number(report.ms.match),
                number(report.ms.write),
              )}
            </p>
          </div>
        </div>
        <ProofTable visit={visit} proof={proof} />
      </div>
      <Presets visit={visit} presets={report.presets} />
      <Files visit={visit} />
      <p className="mt-10 max-w-[46rem] text-sm text-soft">
        {t.area.peopleNote}
      </p>
    </>
  );
}

function Go({ href, children }: { href: string; children: ReactNode }) {
  return (
    <PageLink
      href={href}
      className="relative inline-block font-semibold text-stamp underline underline-offset-4 hover:text-press"
    >
      {children}
    </PageLink>
  );
}

function Waiting({
  text,
  link,
  href,
}: {
  text: string;
  link: string;
  href: string | null;
}) {
  return (
    <li className="flex min-h-14 items-center justify-between gap-4 py-2">
      <span className={href ? "font-semibold" : "text-soft"}>{text}</span>
      {href && (
        <PageLink
          href={href}
          className="relative rounded-sm bg-stamp px-4 py-2 font-semibold text-paper hover:bg-press"
        >
          {link}
        </PageLink>
      )}
    </li>
  );
}

const PARTS = [
  "sales",
  "cardFees",
  "charges",
  "differences",
  "notSales",
  "doubts",
] as const satisfies (keyof Proof)[];

function ProofTable({
  visit: { t, lang },
  proof,
}: {
  visit: Visit;
  proof: Proof;
}) {
  const text = t.overview.proof;
  const isClosed = proof.total === proof.statement;
  const row = (name: (typeof PARTS)[number] | "total" | "statement") => (
    <tr key={name} className={name === "total" ? "border-t-2 border-ink" : ""}>
      <th
        scope="row"
        className={`px-3 py-1.5 text-left ${name in STRONG ? "font-semibold" : "font-normal"}`}
      >
        {text[name]}
      </th>
      <td
        className={`px-3 py-1.5 text-right font-mono ${name in STRONG ? "font-semibold" : ""}`}
      >
        {formatAmount(proof[name], lang)}
      </td>
    </tr>
  );
  return (
    <section aria-labelledby="proof">
      <h2 id="proof" className="text-xl font-semibold">
        {text.title}
      </h2>
      <p className="mt-1 max-w-[34rem] text-soft">{text.lead}</p>
      <div className="relative mt-4">
        <table className="w-full border-y border-rule">
          <thead className="sr-only">
            <tr>
              <th scope="col">{text.item}</th>
              <th scope="col">{text.amount}</th>
            </tr>
          </thead>
          <tbody className="bars">
            {PARTS.map(row)}
            {row("total")}
            {row("statement")}
          </tbody>
        </table>
        <div className="mt-3 flex items-center gap-6">
          <p className={`font-semibold ${isClosed ? "" : "text-pencil"}`}>
            {isClosed
              ? text.closes
              : text.fails(formatMoney(proof.statement - proof.total, lang))}
          </p>
          {isClosed && (
            <Stamp
              className="text-xl sm:absolute sm:right-[38%] sm:bottom-11 sm:text-3xl"
              delay={250}
            />
          )}
        </div>
      </div>
    </section>
  );
}

const STRONG = { total: true, statement: true };

const PRESETS = ["strict", "balanced", "loose"] as const satisfies Preset[];

function Presets({
  visit: { t, lang },
  presets,
}: {
  visit: Visit;
  presets: Report["presets"];
}) {
  const text = t.overview.presets;
  const number = (value: number) => formatNumber(value, lang);
  const rows: [string, (preset: Preset) => string, boolean?][] = [
    [text.settled, (name) => number(presets[name].settled)],
    [text.wrong, (name) => number(presets[name].wrong), true],
    [
      text.wrongMoney,
      (name) => formatAmount(presets[name].wrongCents, lang),
      true,
    ],
    [text.doubts, (name) => number(presets[name].doubts)],
  ];
  return (
    <section aria-labelledby="presets" className="mt-14">
      <h2 id="presets" className="text-xl font-semibold">
        {text.title}
      </h2>
      <p className="mt-1 max-w-[46rem] text-soft">{text.lead}</p>
      {/* The roles keep it a table for screen readers when its rows become grids. */}
      <table role="table" className="mt-4 block w-full sm:table">
        <thead role="rowgroup" className="block sm:table-header-group">
          <tr role="row" className={ROW}>
            <th
              role="columnheader"
              scope="col"
              className="sr-only sm:not-sr-only sm:px-3 sm:pb-2 sm:text-left sm:align-bottom sm:font-normal sm:text-soft"
            >
              {text.setting}
            </th>
            {PRESETS.map((name) => (
              <th
                key={name}
                role="columnheader"
                scope="col"
                className={`pt-2 pb-2 text-right align-top sm:w-[24%] sm:px-4 ${name === "balanced" ? "text-stamp sm:border-x-2 sm:border-t-2 sm:border-stamp sm:text-ink" : ""}`}
              >
                {text.names[name]}
                <span className="mt-0.5 hidden text-sm font-normal text-soft sm:block">
                  {text.how[name]}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="bleed bars block sm:table-row-group">
          {rows.map(([label, value, isMistake], index) => (
            <tr key={label} role="row" className={`${ROW} inset`}>
              <th
                role="rowheader"
                scope="row"
                className="col-span-3 pt-2 text-left font-normal text-soft sm:px-3 sm:py-2 sm:text-ink"
              >
                {label}
              </th>
              {PRESETS.map((name) => (
                <td
                  key={name}
                  role="cell"
                  className={`pb-2 text-right font-mono text-sm sm:px-4 sm:py-2 sm:text-base ${name === "balanced" ? `sm:border-x-2 sm:border-stamp ${index === rows.length - 1 ? "sm:border-b-2" : ""}` : ""} ${isMistake && presets[name].wrong > 0 ? "font-semibold text-pencil" : ""}`}
                >
                  {value(name)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-3 text-sm text-soft sm:hidden">
        {PRESETS.map((name) => (
          <div key={name}>
            <dt className="inline font-semibold">{text.names[name]}: </dt>
            <dd className="inline">{text.how[name]}.</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** On a phone, three numbers side by side below their label. */
const ROW = "grid grid-cols-3 gap-x-3 sm:table-row";

function Files({ visit: { t, area } }: { visit: Visit }) {
  const text = t.overview.files;
  const files = [
    ["statement.ofx", text.statement],
    ["entries.csv", text.entries],
    ["sales.csv", text.sales],
  ];
  return (
    <section aria-labelledby="files" className="mt-14">
      <h2 id="files" className="text-xl font-semibold">
        {text.title}
      </h2>
      <ul className="mt-2 flex flex-wrap gap-x-8 gap-y-1">
        {files.map(([name, label]) => (
          <li key={name}>
            <a
              href={`/w/${area.slug}/${name}`}
              download
              className="inline-block py-1 text-stamp underline underline-offset-4 hover:text-press"
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
