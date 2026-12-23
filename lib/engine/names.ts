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

/**
 * "same": the bank shows this person, as far as a name can tell.
 * "weak": it could be this person, but only the first name is certain.
 */
export type NameMatch = "same" | "weak" | "other";

export function compareNames(payer: string, customer: string): NameMatch {
  return compareWords(nameWords(payer), nameWords(customer));
}

/**
 * The first name has to be equal. Each of the other words on the statement has
 * to be explained by a word of the customer, in the same order.
 */
export function compareWords(
  payer: readonly string[],
  customer: readonly string[],
): NameMatch {
  if (payer.length === 0 || payer[0] !== customer[0]) return "other";
  let match: NameMatch = "weak";
  let next = 1;
  for (let at = 1; at < payer.length; at += 1) {
    const word = payer[at]!;
    const isLast = at === payer.length - 1;
    while (next < customer.length && !explains(customer[next]!, word, isLast)) {
      next += 1;
    }
    if (next === customer.length) return "other";
    next += 1;
    if (word.length > 2) match = "same";
  }
  return match;
}

/** Whole, abbreviated, cut at the end of the line or with one letter wrong. */
function explains(whole: string, shown: string, isLast: boolean): boolean {
  if (shown.length === 1 || isLast) {
    if (whole.startsWith(shown)) return true;
  }
  return whole === shown || isOneLetterAway(whole, shown);
}

function isOneLetterAway(a: string, b: string): boolean {
  const shorter = Math.min(a.length, b.length);
  const longer = Math.max(a.length, b.length);
  // In a short word, one letter makes another name.
  if (shorter < 4 || longer - shorter > 1) return false;
  let start = 0;
  while (start < shorter && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < shorter - start && a.at(-1 - end) === b.at(-1 - end)) end += 1;
  return longer - start - end <= 1;
}
