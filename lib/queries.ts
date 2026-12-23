import type { PoolClient } from "pg";

/** These lists read a row as an `Entry` and as a `Sale`. */
export const ENTRY_COLUMNS = `line, fit_id as "fitId", posted_on as date, cents, memo`;
export const SALE_COLUMNS = `number, sold_on as date, customer_id as "customerId", customer,
  method, cents, fee_cents as "feeCents", due_on as "dueDate", acquirer, deposit_on as "depositDate"`;

/**
 * The statement explained from the other side: from the sales and the decisions.
 * If a cent went missing on the way, the total would not match the statement.
 */
export type Proof = {
  sales: number;
  cardFees: number;
  /** Fines and interest of boletos paid late. */
  charges: number;
  /** What a person accepted that did not match. */
  differences: number;
  notSales: number;
  /** Still waiting for a person. */
  doubts: number;
  total: number;
  statement: number;
};

export async function getProof(client: PoolClient): Promise<Proof> {
  const { rows } = await client.query<Omit<Proof, "total">>(
    `select *
       from (
         select coalesce(sum(s.cents), 0) as sales,
                coalesce(-sum(s.fee_cents), 0) as "cardFees"
           from sales s
           join entries e on (e.workspace_id, e.line) = (s.workspace_id, s.paid_by)
          where e.status = 'settled'
       ) as paid,
       (
         select coalesce(sum(difference_cents) filter (where settled and rule = 'late'), 0) as charges,
                coalesce(sum(difference_cents) filter (where settled and rule is distinct from 'late'), 0) as differences,
                coalesce(sum(cents) filter (where settled and not_sale is not null), 0) as "notSales",
                coalesce(sum(cents) filter (where not settled), 0) as doubts,
                coalesce(sum(cents), 0) as statement
           from (select *, status = 'settled' as settled from entries) as entries
       ) as explained`,
  );
  const { statement, ...parts } = rows[0]!;
  const total = Object.values(parts).reduce((sum, cents) => sum + cents, 0);
  return { ...parts, total, statement };
}
