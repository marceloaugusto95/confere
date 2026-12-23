import type { Cell } from "@/lib/csv";
import type { Sale } from "@/lib/engine/types";
import type { Dictionary } from "@/lib/i18n";
import type { EntryState } from "@/lib/queries";

/** The statement with what became of each entry, for a spreadsheet. */
export function entryRows(entries: EntryState[], t: Dictionary): Cell[][] {
  const { system, right, wrong, situations } = t.csv;
  const answers = new Map([
    [true, right],
    [false, wrong],
  ]);
  return [
    t.csv.entries,
    ...entries.map((entry) => {
      const { decidedBy, approvedBy, isRight } = entry;
      return [
        entry.line,
        entry.date,
        entry.memo,
        { cents: entry.cents },
        situations[entry.status],
        resultOf(entry, t),
        decidedBy && { cents: entry.differenceCents },
        decidedBy === "analyst"
          ? t.area.people.analyst.name
          : decidedBy && system,
        approvedBy && t.area.people.manager.name,
        isRight === null ? null : answers.get(isRight)!,
        entry.note,
      ];
    }),
  ];
}

function resultOf(entry: EntryState, t: Dictionary): string | null {
  if (entry.notSale) return t.notSales[entry.notSale];
  if (entry.rule) return t.rules[entry.rule].label;
  return entry.decidedBy && t.csv.sale;
}

export function saleRows(
  sales: (Sale & { paidBy: number | null })[],
  t: Dictionary,
): Cell[][] {
  return [
    t.csv.sales,
    ...sales.map((sale) => [
      sale.number,
      sale.date,
      sale.customer,
      t.sale.methods[sale.method],
      { cents: sale.cents },
      { cents: sale.feeCents },
      sale.dueDate,
      sale.depositDate,
      sale.paidBy,
    ]),
  ];
}
