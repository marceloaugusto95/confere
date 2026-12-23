import { z } from "zod";

/** The queue also has what the manager reopened, which has no reason of its own. */
export const REASONS = [
  "name_unsure",
  "different_amount",
  "paid_twice",
  "several_options",
  "card_mismatch",
  "no_sale",
  "reopened",
] as const;

/** What the list of entries can be narrowed to. */
export const SITUATIONS = ["review", "waiting", "people", "wrong"] as const;
export const RULES = [
  "reference",
  "payer",
  "payer_sum",
  "late",
  "card",
  "not_sale",
] as const;

const MAX_SEARCH = 80;

/** An address can be typed, shared or old. What makes no sense in it is ignored. */
const Filters = z.object({
  q: z
    .string()
    .transform((text) =>
      text
        .replace(/\p{Cc}/gu, "")
        .trim()
        .slice(0, MAX_SEARCH),
    )
    .catch(""),
  show: z
    .enum([...SITUATIONS, ...RULES])
    .nullable()
    .catch(null),
  page: positive().catch(1),
  reason: z.enum(REASONS).nullable().catch(null),
  line: positive().nullable().catch(null),
});

export type Filters = z.infer<typeof Filters>;

export function readFilters(address: Record<string, unknown>): Filters {
  return Filters.parse(address);
}

const START = readFilters({});

/** The same filters as part of an address, without what is as at the start. */
export function toQuery(filters: Partial<Filters>): string {
  const chosen = Object.entries(filters).filter(
    ([name, value]) => value !== START[name as keyof Filters],
  );
  const query = new URLSearchParams(
    chosen.map(([name, value]) => [name, String(value)]),
  );
  return chosen.length > 0 ? `?${query}` : "";
}

function positive() {
  return z
    .string()
    .regex(/^[1-9]\d{0,5}$/)
    .transform(Number);
}
