import type { Metadata } from "next";
import { approve, sendBack } from "@/app/actions";
import { Frame, OnlyFor } from "@/components/area/frame";
import { BELOW, EntryLine, SaleLines } from "@/components/area/lines";
import { News } from "@/components/area/news";
import { Title } from "@/components/area/title";
import { Submit } from "@/components/submit";
import { MAX_NOTE } from "@/lib/decisions";
import { readFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { APPROVAL_CENTS, can } from "@/lib/permissions";
import { type Decision, getEntry, listApprovals } from "@/lib/queries";
import { look, readReconciled, readVisit, type Visit } from "@/lib/visit";

type Props = PageProps<"/w/[slug]/[role]/approvals">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t } = await readVisit(params);
  return { title: t.approvals.title };
}

export default async function ApprovalsPage({ params, searchParams }: Props) {
  const visit = await readReconciled(params);
  const filters = readFilters(await searchParams);
  const { counts, decisions, done } = await look(visit, async (client) => ({
    decisions: await listApprovals(client),
    done: filters.done ? await getEntry(client, filters.done) : null,
  }));

  const { t, role } = visit;
  return (
    <Frame visit={visit} page="approvals" counts={counts}>
      <Title moment={decisions.length} lead={t.approvals.lead}>
        {t.approvals.title}
      </Title>
      <News visit={visit} problem={filters.problem} done={done} />
      {decisions.length === 0 && <p className="text-lg">{t.approvals.empty}</p>}
      {decisions.length > 0 && !can(role, "approve") && (
        <div className="mb-8">
          <OnlyFor visit={visit} allowed="manager" path="/approvals" />
        </div>
      )}
      <ol className="space-y-12">
        {decisions.map((decision) => (
          <li key={decision.line}>
            <Waiting visit={visit} decision={decision} />
          </li>
        ))}
      </ol>
    </Frame>
  );
}

type WaitingProps = { visit: Visit; decision: Decision };

/** A decision, and why it needs a second person. */
function Waiting({ visit, decision }: WaitingProps) {
  const { t, lang, area, role } = visit;
  const { line, cents, differenceCents, notSale, sales } = decision;
  const name = t.entry.title(formatNumber(line, lang));
  const why = [
    differenceCents !== 0 &&
      t.approvals.why.difference(formatMoney(Math.abs(differenceCents), lang)),
    Math.abs(cents) > APPROVAL_CENTS && t.approvals.why.large,
    notSale && cents > 0 && t.approvals.why.notSale,
  ].filter(Boolean);
  return (
    <article aria-labelledby={`entry-${line}`}>
      <h2 id={`entry-${line}`} className="mb-2 text-xl font-semibold">
        {name}
      </h2>
      <EntryLine visit={visit} entry={decision} />
      <h3 className={`mt-4 mb-1 text-sm text-soft ${BELOW}`}>
        {t.approvals.decided}
      </h3>
      {notSale ? (
        <p className={`font-semibold ${BELOW}`}>{t.notSales[notSale]}</p>
      ) : (
        <SaleLines visit={visit} sales={sales} />
      )}
      <p className={`mt-2 text-pencil ${BELOW}`}>{why.join(" ")}</p>
      {can(role, "approve") && (
        <div
          className={`mt-4 flex flex-wrap items-end gap-x-10 gap-y-4 ${BELOW}`}
        >
          <form action={approve.bind(null, area.slug, role)}>
            <input type="hidden" name="line" value={line} />
            <Submit busy={t.review.saving}>
              {t.approvals.approve}
              <span className="sr-only">: {name}</span>
            </Submit>
          </form>
          <form
            action={sendBack.bind(null, area.slug, role)}
            className="flex min-w-0 grow flex-wrap items-end gap-3"
          >
            <input type="hidden" name="line" value={line} />
            <label className="min-w-0 grow sm:max-w-md">
              <span className="text-sm text-soft">{t.approvals.reason}</span>
              <input
                type="text"
                name="note"
                required
                maxLength={MAX_NOTE}
                className="block min-h-11 w-full border border-edge bg-paper px-3"
              />
            </label>
            <Submit look="quiet" busy={t.review.saving}>
              {t.approvals.sendBack}
              <span className="sr-only">: {name}</span>
            </Submit>
          </form>
        </div>
      )}
    </article>
  );
}
