import { PageLink } from "@/components/area/page-link";
import { formatNumber } from "@/lib/format";
import type { Page } from "@/lib/queries";
import type { Visit } from "@/lib/visit";

type Props = {
  visit: Visit;
  list: Page<unknown>;
  addressOf: (page: number) => string;
};

export function Pagination({ visit, list, addressOf }: Props) {
  const { page, pages } = list;
  if (pages === 1) return null;
  const { t, lang } = visit;
  const steps = [
    { label: t.pagination.previous, to: page - 1 },
    { label: t.pagination.next, to: page + 1 },
  ];
  return (
    <nav
      aria-label={t.pagination.label}
      className="mt-6 flex flex-wrap items-center gap-3"
    >
      {steps.map(({ label, to }) =>
        to >= 1 && to <= pages ? (
          <PageLink
            key={label}
            href={addressOf(to)}
            className="relative min-h-11 rounded-sm border border-stamp px-4 py-2 font-semibold text-stamp hover:bg-stamp hover:text-paper"
          >
            {label}
          </PageLink>
        ) : null,
      )}
      <p className="text-soft">
        {t.pagination.of(formatNumber(page, lang), formatNumber(pages, lang))}
      </p>
    </nav>
  );
}
