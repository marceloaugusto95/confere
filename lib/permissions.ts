import type { Actor } from "@/lib/db";
import type { NotSale } from "@/lib/engine/types";

/** Who a visitor can be. In a real system, this would come from the login. */
export const ROLES = ["analyst", "manager", "auditor"] as const;

export type Role = (typeof ROLES)[number];

export type Action = "decide" | "note" | "approve" | "send_back" | "reopen";

const WHO: Record<Action, Role> = {
  decide: "analyst",
  note: "analyst",
  approve: "manager",
  send_back: "manager",
  reopen: "manager",
};

/** The screen hides what a role cannot do, and the policies of the database refuse it. */
export function can(actor: Actor, action: Action): boolean {
  return WHO[action] === actor;
}

export function isRole(value: unknown): value is Role {
  return ROLES.includes(value as Role);
}

/** Above R$ 1,000.00, a second person has to look. */
export const APPROVAL_CENTS = 100_000;

/** The database has the same rule, in the constraint "entries_need_approval". */
export function needsApproval(
  cents: number,
  differenceCents: number,
  notSale: NotSale | null,
): boolean {
  return (
    differenceCents !== 0 ||
    Math.abs(cents) > APPROVAL_CENTS ||
    (notSale !== null && cents > 0)
  );
}
