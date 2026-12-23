"use server";

import { cookies, headers } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import type { Context } from "@/lib/db";
import * as decisions from "@/lib/decisions";
import { DomainError, type ErrorCode } from "@/lib/errors";
import { type Problem, readFilters, toQuery } from "@/lib/filters";
import { reconcileWorkspace } from "@/lib/import";
import {
  isLang,
  type Lang,
  LANG_COOKIE,
  LANG_COOKIE_SECONDS,
} from "@/lib/lang";
import { isRole, type Role } from "@/lib/permissions";
import { addressOf, AREA_COOKIE, OVER } from "@/lib/visit";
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
    decisions.approve(context, { line, seen: seenOf(form) }),
  );
}

export async function sendBack(
  slug: string,
  role: Role,
  form: FormData,
): Promise<void> {
  await answer("approvals", slug, role, form, (context, line) =>
    decisions.sendBack(context, {
      line,
      seen: seenOf(form),
      note: noteOf(form),
    }),
  );
}

export async function reopen(
  slug: string,
  role: Role,
  form: FormData,
): Promise<void> {
  await answer("entry", slug, role, form, (context, line) =>
    decisions.reopen(context, {
      line,
      seen: seenOf(form),
      note: noteOf(form),
    }),
  );
}

/** Makes one change and goes back to the page, which tells what happened. */
async function answer(
  page: "review" | "approvals" | "entry",
  slug: string,
  role: Role,
  form: FormData,
  work: (context: Context, line: number) => Promise<number>,
): Promise<never> {
  const { area, base } = await readPlace(slug, role);
  const { line, reason } = readFilters(Object.fromEntries(form));
  const news = await newsOf(async () => {
    if (!line) throw new DomainError("invalid_request");
    return work({ workspaceId: area.id, actor: role }, line);
  });
  if (page === "entry") redirect(`${base}/entries/${line}${toQuery(news)}`);
  if (page === "approvals") redirect(`${base}/approvals${toQuery(news)}`);
  // The same case stays open when nothing was changed.
  const place = "problem" in news ? { reason, line } : { reason };
  redirect(`${base}/review${toQuery({ ...place, ...news })}`);
}

/** What the next page has to tell: the line of the change in the history, or why there is none. */
async function newsOf(
  work: () => Promise<number>,
): Promise<{ done: number } | { problem: Problem }> {
  try {
    return { done: await work() };
  } catch (error) {
    if (error instanceof DomainError && isProblem(error.code)) {
      return { problem: error.code };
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
  if (!area) redirect(OVER);
  return { area, base: addressOf(area.slug, role) };
}

/** The last event of the entry on the page of the form. Without it, there is no match. */
function seenOf(form: FormData): number {
  return Number(form.get("seen") ?? NaN);
}

function noteOf(form: FormData): string {
  return String(form.get("note") ?? "");
}
