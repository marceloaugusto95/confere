import { type Lang, LOCALES } from "@/lib/lang";

const DAYS: Record<Lang, Intl.DateTimeFormatOptions> = {
  en: { month: "short", day: "numeric" },
  pt: { month: "2-digit", day: "2-digit" },
};

/** A day of the statement has no time zone, so it is read and written in the same one. */
export function formatDay(day: string, lang: Lang): string {
  const options = { ...DAYS[lang], timeZone: "UTC" };
  return new Intl.DateTimeFormat(LOCALES[lang], options).format(new Date(day));
}

export function formatMoment(at: Date, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALES[lang], {
    ...DAYS[lang],
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Sao_Paulo",
  }).format(at);
}

export function formatNumber(value: number, lang: Lang): string {
  return new Intl.NumberFormat(LOCALES[lang]).format(value);
}

/** Rounds down: only everything is 100%. */
export function formatShare(part: number, total: number, lang: Lang): string {
  return new Intl.NumberFormat(LOCALES[lang], {
    style: "percent",
    maximumFractionDigits: 1,
    roundingMode: "floor",
  }).format(total === 0 ? 0 : part / total);
}

export function formatSize(bytes: number, lang: Lang): string {
  return `${formatNumber(Math.round(bytes / 1024), lang)} KB`;
}

export function hoursUntil(moment: Date, now = new Date()): number {
  return Math.ceil((moment.getTime() - now.getTime()) / 3_600_000);
}
