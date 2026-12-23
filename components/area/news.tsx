import { Landing } from "@/components/landing";
import { Stamp } from "@/components/stamp";
import type { Filters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import type { Change } from "@/lib/queries";
import type { Visit } from "@/lib/visit";

type Props = {
  visit: Visit;
  problem: Filters["problem"];
  /** Read from the history, so the same address always tells the same. */
  done: Change | null;
};

/** What the last change did. It comes before the title, because the reading goes on from here. */
export function News({ visit, problem, done }: Props) {
  if (!problem && !done) return null;
  const isGood = !problem && done?.details.isRight !== false;
  const isSettled =
    done?.action === "approved" ||
    (done?.action === "decided" && !done.details.waits);
  return (
    <Landing
      as="p"
      isNews
      moment={problem ?? done?.id}
      className={`mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-l-4 py-2 pl-4 ${isGood ? "border-stamp" : "border-pencil"}`}
    >
      <span>{problem ? visit.t.problems[problem] : tell(visit, done!)}</span>
      {isGood && isSettled && <Stamp className="text-sm" />}
    </Landing>
  );
}

function tell({ t, lang }: Visit, change: Change): string {
  const line = formatNumber(change.line, lang);
  if (change.action === "noted") return t.done.noted(line);
  if (change.action === "approved") return t.done.approved(line);
  if (change.action !== "decided") return t.done.returned(line);
  const { sales = [], notSale, isRight, waits } = change.details;
  return [
    notSale
      ? t.done.notSale(line, t.notSales[notSale])
      : t.done.matched(line, t.sale.orders(sales.map(String))),
    isRight ? t.done.right : t.done.wrong,
    waits && t.done.waits,
  ]
    .filter(Boolean)
    .join(" ");
}
