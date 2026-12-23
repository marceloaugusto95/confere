import { NextResponse, type NextRequest } from "next/server";
import { isLang, LANG_COOKIE, LANG_COOKIE_SECONDS } from "@/lib/lang";

/** The language switch is a link. The choice moves to a cookie, and the address stays clean. */
export function proxy({ nextUrl, headers }: NextRequest): NextResponse {
  const lang = nextUrl.searchParams.get("lang");
  if (!isLang(lang)) return NextResponse.next();
  const address = nextUrl.clone();
  // The link only knows the language. The case and the filters are in the page it was on.
  const page = URL.parse(headers.get("referer") ?? "");
  if (page?.pathname === address.pathname) address.search = page.search;
  address.searchParams.delete("lang");
  const response = NextResponse.redirect(address);
  response.cookies.set(LANG_COOKIE, lang, {
    sameSite: "lax",
    path: "/",
    maxAge: LANG_COOKIE_SECONDS,
  });
  return response;
}

/** The home pages have one address for each language, and do not need this. */
export const config = {
  matcher: [
    {
      source: "/((?!_next/|pt$).+)",
      has: [{ type: "query", key: "lang" }],
    },
  ],
};
