import type { ReactNode } from "react";
import { PageLink } from "@/components/area/page-link";
import { formatNumber, hoursUntil } from "@/lib/format";
import { ROLES } from "@/lib/permissions";
import type { Counts } from "@/lib/queries";
import { addressOf, type Visit } from "@/lib/visit";

export const PAGES = {
  overview: "",
  review: "/review",
  approvals: "/approvals",
  entries: "/entries",
  history: "/history",
};

export type PageName = keyof typeof PAGES;

type Props = {
  visit: Visit;
  page: PageName;
  counts: Counts;
  /** What to keep in the address when the visitor becomes someone else. */
  path?: string;
  children: ReactNode;
};

/** Who the visitor is, and the way to the other pages. */
export function Frame({ visit, page, counts, path, children }: Props) {
  const { t, lang, area, base, role } = visit;
  const waiting: Partial<Record<PageName, number>> = {
    review: counts.review,
    approvals: counts.waiting,
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pb-4">
        <nav
          aria-label={t.area.youAre}
          className="flex flex-wrap items-center gap-x-3 gap-y-2"
        >
          <span className="text-sm text-soft">{t.area.youAre}</span>
          <ul className="flex divide-x divide-ink rounded-sm border border-ink">
            {ROLES.map((option) => {
              const { name, job } = t.area.people[option];
              return (
                <li key={option}>
                  <PageLink
                    href={addressOf(area.slug, option) + (path ?? PAGES[page])}
                    aria-current={option === role ? "true" : undefined}
                    className="relative block px-3 py-1.5 leading-tight hover:bg-bar aria-[current]:bg-ink aria-[current]:text-paper"
                  >
                    <span className="font-semibold">{name}</span>{" "}
                    <span className="block text-xs sm:inline sm:text-sm">
                      {job}
                    </span>
                  </PageLink>
                </li>
              );
            })}
          </ul>
        </nav>
        <p className="text-sm text-soft lg:ml-auto">
          {t.area.closes(hoursUntil(area.expiresAt))}
        </p>
      </div>
      <nav aria-label={t.area.pages} className="bleed bg-bar">
        <ul className="inset flex flex-wrap gap-x-5">
          {(Object.keys(PAGES) as PageName[]).map((name) => (
            <li key={name}>
              <PageLink
                href={base + PAGES[name]}
                aria-current={name === page ? "page" : undefined}
                className="relative flex items-baseline gap-1.5 border-b-4 border-transparent py-2 hover:border-rule aria-[current]:border-stamp aria-[current]:font-semibold"
              >
                {t.area.nav[name]}
                {waiting[name] ? (
                  <span className="font-mono text-sm">
                    {formatNumber(waiting[name], lang)}
                  </span>
                ) : null}
              </PageLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="pt-8">{children}</div>
    </>
  );
}

/** Explains why the buttons are not here, and how to have them. */
export function OnlyFor({
  visit: { t, area, role },
  allowed,
  path,
}: {
  visit: Visit;
  allowed: "analyst" | "manager";
  path: string;
}) {
  const { name } = t.area.people[allowed];
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-soft">
      {t.area.only(name, t.area.people[role].name)}
      <PageLink
        href={addressOf(area.slug, allowed) + path}
        className="relative py-1 font-semibold text-stamp underline underline-offset-4 hover:text-press"
      >
        {t.area.become(name)}
      </PageLink>
    </p>
  );
}
