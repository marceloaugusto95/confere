/** Words like the ones in "Maria da Silva" come and go, so they say nothing. */
const LINKS = new Set(["DA", "DAS", "DE", "DO", "DOS", "E"]);

/** Upper case and without accents, as on a bank statement. */
export function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toUpperCase();
}

/** The words of a name that tell people apart. */
export function nameWords(name: string): string[] {
  return plain(name)
    .split(/\s+/)
    .filter((word) => word !== "" && !LINKS.has(word));
}
