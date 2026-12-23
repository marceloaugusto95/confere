import type { ReactNode } from "react";
import { decide, leaveNote } from "@/app/actions";
import { OnlyFor } from "@/components/area/frame";
import { BELOW, EntryLine, SaleLines } from "@/components/area/lines";
import { PageLink } from "@/components/area/page-link";
import { SearchForm } from "@/components/area/search-form";
import { Landing } from "@/components/landing";
import { Submit } from "@/components/submit";
import { MAX_NOTE } from "@/lib/decisions";
import { type Candidate, canSearch } from "@/lib/engine/candidates";
import type { Entry, NotSale } from "@/lib/engine/types";
import { type Filters, toQuery } from "@/lib/filters";
import { formatDay, formatNumber } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { can, needsApproval } from "@/lib/permissions";
import { type Case, queueReasonOf } from "@/lib/queries";
import type { Visit } from "@/lib/visit";

type Props = { visit: Visit; open: Case; filters: Filters };

/** One entry that the system did not settle, with all that helps to decide. */
export function OpenCase({ visit, open, filters }: Props) {
  const { t, lang, base, role } = visit;
  const { entry, candidates, found, twins } = open;
  const reason = t.reasons[queueReasonOf(entry)];
  const isMine = can(role, "decide");
  // The address may still have the search of a case that somebody has settled.
  const searched = found ? filters.q : "";
  const place = { reason: filters.reason, line: entry.line };
  const options = { visit, entry, place, isMine };
  return (
    <section aria-labelledby="case">
      <Landing
        as="h2"
        id="case"
        // Whoever chooses in the queue is taken to the case, even if it is the same one.
        moment={`${filters.reason} ${entry.line}`}
        className="mb-3 text-xl font-semibold"
      >
        {t.review.entry(formatNumber(entry.line, lang))}
      </Landing>
      <EntryLine visit={visit} entry={entry} />
      <div className={`mt-3 space-y-1 ${BELOW}`}>
        <p>
          <strong className="font-semibold text-pencil">{reason.label}</strong>{" "}
          <span className="text-soft">{reason.why}</span>
        </p>
        {entry.note && (
          <p>
            <span className="font-semibold">{t.review.note}:</span>{" "}
            <span className="break-words whitespace-pre-line">
              {entry.note}
            </span>
          </p>
        )}
        {twins.map((twin) => (
          <p key={twin.line}>
            <PageLink
              href={`${base}/entries/${twin.line}`}
              className="link font-semibold"
            >
              {t.review.twin(
                formatNumber(twin.line, lang),
                formatDay(twin.date, lang),
              )}
            </PageLink>
          </p>
        ))}
      </div>
      {!isMine && (
        <div className="mt-6">
          <OnlyFor
            visit={visit}
            allowed="analyst"
            path={`/review${toQuery(place)}`}
          />
        </div>
      )}

      {entry.cents > 0 && (
        <Part title={t.review.candidates}>
          {candidates.length > 0 ? (
            <Options {...options} candidates={candidates} />
          ) : (
            <p className="text-soft">{t.review.noCandidates}</p>
          )}
        </Part>
      )}
      {canSearch(entry) && (
        <Part title={t.review.search}>
          <SearchForm action={`${base}/review`} shown={{ q: searched }}>
            <Place {...place} />
            <label className="min-w-0 grow">
              <span className="text-sm text-soft">{t.review.searchHint}</span>
              <input
                type="search"
                name="q"
                defaultValue={searched}
                className="block min-h-11 w-full border border-edge bg-paper px-3"
              />
            </label>
            <Submit look="quiet" busy={t.review.toSearch}>
              {t.review.toSearch}
            </Submit>
          </SearchForm>
          <p role="status" className="mt-3 text-soft">
            {found &&
              t.review.found(found.total, found.closest.length, searched)}
          </p>
          {found && found.total > 0 && (
            <Options {...options} candidates={found.closest} />
          )}
        </Part>
      )}

      {isMine && (
        <>
          <Part title={t.review.notSale}>
            <form
              action={decide.bind(null, visit.area.slug, role)}
              className="flex flex-wrap gap-3"
            >
              <Place {...place} />
              {(entry.cents > 0 ? CAME_IN : WENT_OUT).map((kind) => (
                <Submit
                  key={kind}
                  look="quiet"
                  name="notSale"
                  value={kind}
                  busy={t.review.saving}
                >
                  {t.notSales[kind]}
                </Submit>
              ))}
            </form>
            {entry.cents > 0 && (
              <p className="mt-2 text-sm text-soft">{t.review.notSaleHint}</p>
            )}
          </Part>
          <Part title={t.review.later}>
            <form
              key={entry.line}
              action={leaveNote.bind(null, visit.area.slug, role)}
              className="space-y-3"
            >
              <Place {...place} />
              <label className="block">
                <span className="text-sm text-soft">{t.review.laterHint}</span>
                <textarea
                  name="note"
                  rows={2}
                  required
                  maxLength={MAX_NOTE}
                  className="block w-full border border-edge bg-paper px-3 py-2"
                />
              </label>
              <Submit look="quiet" busy={t.review.saving}>
                {t.review.toLater}
              </Submit>
            </form>
          </Part>
        </>
      )}
    </section>
  );
}

/** What an entry can be when it pays no sale, by the side the money went. */
const CAME_IN: NotSale[] = ["paid_twice", "own_transfer", "other"];
const WENT_OUT: NotSale[] = ["bank_fee", "own_transfer", "other"];

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h3 className="mb-3 font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** Which case a form is about, and the filter to keep after it. */
function Place({ line, reason }: Pick<Filters, "line" | "reason">) {
  return (
    <>
      <input type="hidden" name="line" value={line ?? ""} />
      {reason && <input type="hidden" name="reason" value={reason} />}
    </>
  );
}

type OptionsProps = {
  visit: Visit;
  entry: Entry;
  place: Pick<Filters, "line" | "reason">;
  isMine: boolean;
  candidates: Candidate[];
};

/** The sales that a person can choose. The best evidence comes first, but no button stands out. */
function Options({ visit, entry, place, isMine, candidates }: OptionsProps) {
  const { t, area, role } = visit;
  return (
    <form action={decide.bind(null, area.slug, role)}>
      <Place {...place} />
      <ol className="divide-y divide-rule border-y border-rule">
        {candidates.map((candidate) => {
          const { sales, differenceCents } = candidate;
          const numbers = sales.map(({ number }) => String(number));
          return (
            <li key={numbers.join()} className="py-4">
              <SaleLines visit={visit} sales={sales} />
              <div
                className={`mt-2 flex flex-wrap items-center gap-x-6 gap-y-3 ${BELOW}`}
              >
                <Evidence visit={visit} candidate={candidate} />
                {isMine && (
                  <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                    {needsApproval(entry.cents, differenceCents, null) && (
                      <span className="text-sm text-soft">
                        {t.review.needsApproval}
                      </span>
                    )}
                    <Submit
                      look="quiet"
                      name="sales"
                      value={numbers.join()}
                      busy={t.review.saving}
                    >
                      {sales.length === 1
                        ? t.review.choose
                        : t.review.chooseGroup(sales.length)}
                      <span className="sr-only">
                        : {t.sale.orders(numbers)}
                      </span>
                    </Submit>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </form>
  );
}

const TONES = {
  good: { mark: "✓", color: "text-stamp" },
  bad: { mark: "✗", color: "text-pencil" },
  plain: { mark: "·", color: "text-soft" },
};

/** What speaks for this sale and what speaks against it. */
function Evidence({
  visit: { t, lang },
  candidate: { differenceCents, name, days },
}: {
  visit: Visit;
  candidate: Candidate;
}) {
  const amount = formatMoney(Math.abs(differenceCents), lang);
  const items: [keyof typeof TONES, string][] = [];
  if (differenceCents === 0) items.push(["good", t.evidence.sameAmount]);
  if (differenceCents < 0) items.push(["bad", t.evidence.missing(amount)]);
  if (differenceCents > 0) items.push(["bad", t.evidence.extra(amount)]);
  if (name) {
    const tone = { same: "good", weak: "plain", other: "bad" } as const;
    items.push([tone[name], t.evidence.name[name]]);
  }
  if (days !== null) items.push(["plain", t.evidence.days(days)]);
  return (
    <ul className="flex flex-wrap gap-x-4 text-sm">
      {items.map(([tone, text]) => (
        <li key={text} className={TONES[tone].color}>
          <span aria-hidden>{TONES[tone].mark}</span> {text}
        </li>
      ))}
    </ul>
  );
}
