import type { Metadata } from "next";
import { Enter } from "@/components/enter";
import { Stamp } from "@/components/stamp";
import { dictionaryOf, HOME } from "@/lib/i18n";
import { type Lang, LOCALES } from "@/lib/lang";
import { formatAmount } from "@/lib/money";
import { SITE_URL } from "@/lib/site";

export function homeMetadata(lang: Lang): Metadata {
  const { title, description } = dictionaryOf(lang).site;
  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    alternates: {
      canonical: HOME[lang],
      languages: { [LOCALES.en]: HOME.en, [LOCALES.pt]: HOME.pt },
    },
    openGraph: { title, description, type: "website", url: HOME[lang] },
  };
}

export function Home({ lang }: { lang: Lang }) {
  const t = dictionaryOf(lang).home;
  const [fact, question] = t.title;
  return (
    <>
      <div className="pt-8 pb-10 sm:pt-12">
        <h1 className="font-mono text-[clamp(1.9rem,5.4vw,4.1rem)] leading-[1.08] font-semibold tracking-[-0.045em]">
          {fact} <span className="block text-stamp">{question}</span>
        </h1>
        <div className="mt-6 grid items-end gap-x-12 gap-y-6 lg:grid-cols-[1fr_auto]">
          <p className="max-w-[42rem] text-lg text-soft sm:text-xl">{t.lead}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:flex-col lg:items-end">
            <Enter lang={lang} />
            <p className="text-sm text-soft">{t.note}</p>
          </div>
        </div>
      </div>
      <Examples lang={lang} />
      <ul className="mt-14 grid gap-8 sm:grid-cols-3">
        {t.points.map(({ title, text }) => (
          <li key={title}>
            <h2 className="text-xl leading-snug font-semibold">{title}</h2>
            <p className="mt-2 text-soft">{text}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

/** As the bank writes them. The last one is a doubt. */
const LINES = [
  { memo: "PIX RECEBIDO JOAO P ALMEI", cents: 12_990 },
  { memo: "LIQUIDACAO BOLETO TITULO 40112", cents: 23_527 },
  { memo: "DEPOSITO CARTOES DUNA", cents: 841_277 },
  { memo: "PIX RECEBIDO MARIA S", cents: 8_990 },
];

/** The whole idea in four lines of a statement. */
function Examples({ lang }: { lang: Lang }) {
  const t = dictionaryOf(lang).home.examples;
  return (
    <section aria-labelledby="examples">
      <h2 id="examples" className="mb-3 font-semibold">
        {t.title}
      </h2>
      <ol className="bleed bars">
        {LINES.map(({ memo, cents }, index) => {
          const { what, why } = t.rows[index]!;
          const isDoubt = index === LINES.length - 1;
          return (
            <li
              key={memo}
              className="inset grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 md:grid-cols-[minmax(0,5fr)_7rem_minmax(0,6fr)_9rem]"
            >
              <p className="font-mono text-sm sm:text-base">{memo}</p>
              <p className="text-right font-mono text-sm font-semibold sm:text-base">
                {formatAmount(cents, lang)}
              </p>
              <p className="md:pl-6">
                <span
                  className={`block font-semibold ${isDoubt ? "text-pencil" : ""}`}
                >
                  {what}
                </span>
                <span className="text-sm text-soft">{why}</span>
              </p>
              <span className="justify-self-end">
                {isDoubt ? (
                  <Question />
                ) : (
                  <Stamp className="text-sm" delay={500 + index * 350} />
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {t.note && (
        <p className="mt-3 max-w-[46rem] text-sm text-soft">{t.note}</p>
      )}
    </section>
  );
}

/** Circled by hand, with the red pencil. */
function Question() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 48 40"
      className="mr-5 h-9 fill-none stroke-pencil"
      strokeWidth="2.5"
      strokeLinecap="round"
    >
      <path d="M30 5C17 1 5 9 5 20c0 10 9 15 20 14 12-1 19-8 18-17C42 8 32 4 20 6" />
      <path d="M19 15c1-5 10-5 10 0 0 4-5 4-5 8M24 28v.2" />
    </svg>
  );
}
