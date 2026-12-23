"use server";

import { cookies, headers } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import type { Context } from "@/lib/db";
import * as decisions from "@/lib/decisions";
import { DomainError, type ErrorCode } from "@/lib/errors";
import {
  type Filters,
  type Problem,
  readFilters,
  toQuery,
} from "@/lib/filters";
import { reconcileWorkspace } from "@/lib/import";
import {
  isLang,
  type Lang,
  LANG_COOKIE,
  LANG_COOKIE_SECONDS,
} from "@/lib/lang";
import { isRole, type Role } from "@/lib/permissions";
import { addressOf, AREA_COOKIE } from "@/lib/visit";
import {
  cleanUp,
  enterWorkspace,
  findWorkspace,
  type Workspace,
} from "@/lib/workspaces";

/*
 * Every form of the site ends here. All that arrives was written by the browser,
 * also what the page had filled in, so nothing is used before it is checked.
 * What a person may do is checked by the services, and again by the database.
 */

/** Goes back to the area of this browser, or opens a new one. */
export async function enter(lang: Lang): Promise<void> {
  const jar = await cookies();
  const isHttps = (await headers()).get("x-forwarded-proto") === "https";
  const settings = { path: "/", sameSite: "lax", secure: isHttps } as const;

  const area = await enterWorkspace(jar.get(AREA_COOKIE)?.value).catch(
    (error: unknown) => {
      if (error instanceof DomainError) redirect("/full");
      throw error;
    },
  );
  jar.set(AREA_COOKIE, area.slug, {
    ...settings,
    httpOnly: true,
    expires: area.expiresAt,
  });
  jar.set(LANG_COOKIE, isLang(lang) ? lang : "en", {
    ...settings,
    maxAge: LANG_COOKIE_SECONDS,
  });
  after(cleanUp);
  redirect(addressOf(area.slug, "analyst"));
}

export async function reconcile(slug: string, role: Role): Promise<void> {
  const { area, base } = await readPlace(slug, role);
  await reconcileWorkspace(area);
  redirect(base, RedirectType.replace);
}

const Sales = z
  .string()
  .regex(/^\d{1,9}(,\d{1,9})*$/)
  .transform((text) => text.split(",").map(Number));
const Choice = z.union([
  z.object({ sales: Sales }),
  z.object({
    notSale: z.enum(["bank_fee", "own_transfer", "paid_twice", "other"]),
  }),
]);

export async function decide(
  slug: string,
  role: Role,
  form: FormData,
): Promise<void> {
  const choice = Choice.safeParse(Object.fromEntries(form));
  await answer("review", slug, role, form, (context, line) => {
    if (!choice.success) throw new DomainError("invalid_request");
    return decisions.decide(context, { line, ...choice.data });
  });
}

export async function leaveNote(
  slug: string,
  role: Role,
  form: FormData,
): Promise<void> {
  await answer("review", slug, role, form, (context, line) =>
    decisions.leaveNote(context, { line, note: noteOf(form) }),
  );
}

export async function approve(
  slug: string,
  role: Role,
  form: FormData,
): Promise<void> {
  await answer("approvals", slug, role, form, (context, line) =>
    decisions.approve(context, { line }),
  );
}

export async function sendBack(
  slug: string,
  role: Role,
  form: FormData,
): Promise<void> {
  await answer("approvals", slug, role, form, (context, line) =>
    decisions.sendBack(context, { line, note: noteOf(form) }),
  );
}

export async function reopen(
  slug: string,
  role: Role,
  form: FormData,
): Promise<void> {
  await answer("entry", slug, role, form, (context, line) =>
    decisions.reopen(context, { line, note: noteOf(form) }),
  );
}

/** Makes one change and goes back to the page, which tells what happened. */
async function answer(
  page: "review" | "approvals" | "entry",
  slug: string,
  role: Role,
  form: FormData,
  work: (context: Context, line: number) => Promise<void>,
): Promise<never> {
  const { area, base } = await readPlace(slug, role);
  const { line, reason } = readFilters(Object.fromEntries(form));
  const problem = await problemOf(async () => {
    if (!line) throw new DomainError("invalid_request");
    await work({ workspaceId: area.id, actor: role }, line);
  });

  const news: Partial<Filters> = problem ? { problem } : { done: line };
  if (page === "entry") redirect(`${base}/entries/${line}${toQuery(news)}`);
  if (page === "approvals") redirect(`${base}/approvals${toQuery(news)}`);
  // The same case stays open when nothing was changed.
  const place = problem ? { reason, line } : { reason };
  redirect(`${base}/review${toQuery({ ...place, ...news })}`);
}

async function problemOf(work: () => Promise<void>): Promise<Problem | null> {
  try {
    await work();
    return null;
  } catch (error) {
    if (error instanceof DomainError && isProblem(error.code)) {
      return error.code;
    }
    throw error;
  }
}

function isProblem(code: ErrorCode): code is Problem {
  return code !== "full";
}

async function readPlace(
  slug: string,
  role: Role,
): Promise<{ area: Workspace; base: string }> {
  const area = isRole(role) ? await findWorkspace(String(slug)) : null;
  // The page of an area that is over explains it and offers another one.
  if (!area) redirect(`/w/${encodeURIComponent(String(slug))}`);
  return { area, base: addressOf(area.slug, role) };
}

function noteOf(form: FormData): string {
  return String(form.get("note") ?? "");
}
