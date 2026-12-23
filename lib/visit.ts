import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { inWorkspace } from "@/lib/db";
import { type Dictionary, dictionaryOf } from "@/lib/i18n";
import { isLang, type Lang, LANG_COOKIE } from "@/lib/lang";
import { isRole, type Role } from "@/lib/permissions";
import { type Client, type Counts, getCounts } from "@/lib/queries";
import { findWorkspace, type Workspace } from "@/lib/workspaces";

/**
 * Where every address of an area leads when it is over. It is an ordinary page
 * because the one of `notFound` comes empty and depends on JavaScript.
 */
export const OVER = "/over";

/** Which area this browser was in last. */
export const AREA_COOKIE = "area";

export async function readLang(): Promise<Lang> {
  const lang = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(lang) ? lang : "en";
}

/** Where, as whom and in which language somebody is looking. */
export type Visit = {
  area: Workspace;
  role: Role;
  lang: Lang;
  t: Dictionary;
  /** The start of every address of this person in this area. */
  base: string;
};

export function addressOf(slug: string, role: Role): string {
  return `/w/${slug}/${role}`;
}

type Params = Promise<{ slug: string; role: string }>;

export async function readVisit(params: Params): Promise<Visit> {
  const { slug, role } = await params;
  if (!isRole(role)) notFound();
  const area = await findArea(slug);
  if (!area) redirect(OVER);
  const lang = await readLang();
  return {
    area,
    role,
    lang,
    t: dictionaryOf(lang),
    base: addressOf(area.slug, role),
  };
}

/** For the pages that only make sense after the statement is reconciled. */
export async function readReconciled(params: Params): Promise<Visit> {
  const visit = await readVisit(params);
  if (!visit.area.report) redirect(visit.base);
  return visit;
}

const findArea = cache(findWorkspace);

/** Reads all that a page needs with the rights of the visitor, in one transaction. */
export function look<T extends object>(
  { area, role }: Visit,
  work: (client: Client) => Promise<T>,
): Promise<T & { counts: Counts }> {
  return inWorkspace({ workspaceId: area.id, actor: role }, async (client) => ({
    ...(await work(client)),
    counts: await getCounts(client),
  }));
}
