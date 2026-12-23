import { enter } from "@/app/actions";
import { Submit } from "@/components/submit";
import { dictionaryOf } from "@/lib/i18n";
import type { Lang } from "@/lib/lang";

/** The way into the demo. */
export function Enter({ lang }: { lang: Lang }) {
  const t = dictionaryOf(lang).home;
  return (
    <form action={enter.bind(null, lang)}>
      <Submit busy={t.entering} className="px-6 py-3 text-lg">
        {t.enter}
      </Submit>
    </form>
  );
}
