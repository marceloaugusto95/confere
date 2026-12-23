import { Doto, IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import type { Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { FailureText } from "@/components/failure";
import { dictionaryOf, HOME } from "@/lib/i18n";
import { type Lang, LANGS, LOCALES } from "@/lib/lang";
import { AUTHOR, REPOSITORY } from "@/lib/site";
import "@/app/globals.css";

const sans = IBM_Plex_Sans({ subsets: ["latin"], variable: "--plex-sans" });
const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "600"],
  variable: "--plex-mono",
});
/** Letters made of dots, as the printers made them. Only for the largest numbers. */
const dots = Doto({
  subsets: ["latin"],
  axes: ["ROND"],
  variable: "--doto",
  preload: false,
});

export const paperViewport: Viewport = {
  colorScheme: "light",
  themeColor: "#c8d2cb",
};

/** The proxy turns this into a cookie and brings the visitor back to the same page. */
const SAME_PAGE: Record<Lang, string> = { en: "?lang=en", pt: "?lang=pt" };

type Props = {
  lang: Lang;
  /** Where each language lives. The home page has one address for each. */
  addresses?: Record<Lang, string>;
  children: ReactNode;
};

/** The whole page around the content. Each language of the site starts from here. */
export function Document({ lang, addresses = SAME_PAGE, children }: Props) {
  return (
    <html
      lang={LOCALES[lang]}
      className={`${sans.variable} ${mono.variable} ${dots.variable}`}
    >
      <body className="font-sans antialiased">
        <FailureText value={dictionaryOf(lang).failure}>
          <div className="sheet mx-auto flex min-h-dvh max-w-[80rem] flex-col">
            <Header lang={lang} addresses={addresses} />
            <main className="flex-1">{children}</main>
            <Footer lang={lang} />
          </div>
        </FailureText>
      </body>
    </html>
  );
}

function Header({ lang, addresses }: Required<Omit<Props, "children">>) {
  const t = dictionaryOf(lang);
  return (
    <header className="flex items-center gap-1 py-3">
      <Link
        href={HOME[lang]}
        className="mr-auto rounded-sm border-[3px] border-double border-stamp px-2 py-0.5 leading-6 font-bold tracking-[0.12em] text-stamp uppercase"
      >
        Confere
      </Link>
      <nav aria-label={t.header.language} className="flex">
        {LANGS.map((option) => (
          // A full page load, because the language also changes outside of React.
          <a
            key={option}
            href={addresses[option]}
            lang={LOCALES[option]}
            aria-current={option === lang ? "true" : undefined}
            className="px-2 py-1.5 text-sm text-soft uppercase hover:text-ink aria-[current]:font-bold aria-[current]:text-ink aria-[current]:underline aria-[current]:underline-offset-4"
          >
            {option}
          </a>
        ))}
      </nav>
      <a
        href={REPOSITORY}
        aria-label={t.header.code}
        className="py-1.5 pl-2 text-sm text-soft hover:text-ink"
      >
        GitHub
      </a>
    </header>
  );
}

function Footer({ lang }: { lang: Lang }) {
  const t = dictionaryOf(lang);
  return (
    <footer className="mt-16 pb-8 text-sm text-soft">
      <div className="perforation mb-6" />
      <p>{t.footer.fiction}</p>
      <p>
        {t.footer.by}{" "}
        <a
          href={AUTHOR.url}
          className="inline-block leading-6 text-ink underline underline-offset-4 hover:text-stamp"
        >
          {AUTHOR.name}
        </a>
        .
      </p>
    </footer>
  );
}
