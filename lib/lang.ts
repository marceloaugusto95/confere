export const LANGS = ["en", "pt"] as const;

export type Lang = (typeof LANGS)[number];

/** What the browser and Intl call each language. */
export const LOCALES = { en: "en", pt: "pt-BR" } satisfies Record<Lang, string>;

/** Written by the language switch, and read by the pages that are drawn on request. */
export const LANG_COOKIE = "lang";
export const LANG_COOKIE_SECONDS = 365 * 24 * 60 * 60;

export function isLang(value: unknown): value is Lang {
  return LANGS.includes(value as Lang);
}
