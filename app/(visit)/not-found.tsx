import { Enter } from "@/components/enter";
import { Notice } from "@/components/notice";
import { dictionaryOf } from "@/lib/i18n";
import { readLang } from "@/lib/visit";

export default async function Missing() {
  const lang = await readLang();
  return (
    <Notice {...dictionaryOf(lang).missing}>
      <Enter lang={lang} />
    </Notice>
  );
}
