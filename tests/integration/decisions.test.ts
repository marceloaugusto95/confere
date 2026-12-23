import { describe, expect, it } from "vitest";
import { type Actor, inWorkspace } from "@/lib/db";
import {
  approve,
  type Choice,
  decide,
  leaveNote,
  reopen,
  sendBack,
} from "@/lib/decisions";
import { DomainError } from "@/lib/errors";
import { reconcileWorkspace } from "@/lib/import";
import { getProof } from "@/lib/queries";
import { buildSample } from "@/lib/sample/build";
import {
  createArea,
  lastEvent,
  sql,
  startWithCleanDatabase,
  warmUpPool,
} from "./helpers";

startWithCleanDatabase();

const as = (workspaceId: number, actor: Actor) => ({ workspaceId, actor });
const ana = (id: number) => as(id, "analyst");
const marta = (id: number) => as(id, "manager");

const entryOf = async (id: number, line = 1) =>
  (
    await sql(
      `select status, reason, rule, not_sale, difference_cents, decided_by, approved_by, note
         from entries where workspace_id = $1 and line = $2`,
      [id, line],
    )
  )[0];

const paidBy = async (id: number) =>
  Object.fromEntries(
    (
      await sql<{ number: number; paid_by: number | null }>(
        "select number, paid_by from sales where workspace_id = $1 order by number",
        [id],
      )
    ).map((sale) => [sale.number, sale.paid_by]),
  );

const history = (id: number) =>
  sql(
    "select actor, action, line, details from events where workspace_id = $1 order by id",
    [id],
  );

async function expectProofToClose(id: number) {
  const proof = await inWorkspace(as(id, "auditor"), getProof);
  expect(proof.total).toBe(proof.statement);
  return proof;
}

const refusal = (code: string) => expect.objectContaining({ code });

/** What the manager has in front of them, on a page that was just opened. */
const seen = async (id: number, line = 1) => ({
  seen: await lastEvent(id, line),
});

/** Runs everything at the same time and tells the codes of what was refused. */
async function race(...attempts: Promise<number>[]) {
  const results = await Promise.allSettled(attempts);
  return results
    .flatMap((result) => (result.status === "rejected" ? result.reason : []))
    .map((error) => (error instanceof DomainError ? error.code : error));
}

const IN_QUEUE = {
  status: "review",
  rule: null,
  not_sale: null,
  difference_cents: 0,
  decided_by: null,
  approved_by: null,
};

describe("decide", () => {
  it("settles a case with a sale", async () => {
    const id = await createArea([{}], [{}, {}]);
    const event = await decide(ana(id), { line: 1, sales: [2] });
    expect(event).toBe(await lastEvent(id));

    expect(await entryOf(id)).toEqual({
      ...IN_QUEUE,
      status: "settled",
      reason: "name_unsure",
      decided_by: "analyst",
      note: null,
    });
    expect(await paidBy(id)).toEqual({ 1: null, 2: 1 });
    expect(await history(id)).toEqual([
      {
        actor: "analyst",
        action: "decided",
        line: 1,
        details: {
          sales: [2],
          notSale: null,
          differenceCents: 0,
          waits: false,
          isRight: false,
        },
      },
    ]);
    expect(await expectProofToClose(id)).toMatchObject({
      sales: 10_000,
      doubts: 0,
    });
  });

  it("settles a case that is not a sale", async () => {
    const id = await createArea([{ cents: -5_000, memo: "AJUSTE" }]);
    await decide(ana(id), { line: 1, notSale: "bank_fee" });
    expect(await entryOf(id)).toMatchObject({
      status: "settled",
      not_sale: "bank_fee",
    });
    expect(await expectProofToClose(id)).toMatchObject({ notSales: -5_000 });
  });

  it.each([
    ["the exact amount", 100_000, { sales: [1] }, "settled"],
    ["one cent less", 99_999, { sales: [1] }, "waiting"],
    ["one cent more than R$ 1,000.00", 100_001, { sales: [2] }, "waiting"],
    ["money that came in and is no sale", 1, { notSale: "other" }, "waiting"],
    ["R$ 1,000.00 that went out", -100_000, { notSale: "other" }, "settled"],
    ["one cent more going out", -100_001, { notSale: "other" }, "waiting"],
  ] as const)(
    "asks for approval only when it has to: %s",
    async (_, cents, choice, status) => {
      const id = await createArea(
        [{ cents }],
        [{ cents: 100_000 }, { cents: 100_001 }],
      );
      await decide(ana(id), { line: 1, ...choice } as Choice);
      expect(await entryOf(id)).toMatchObject({ status, approved_by: null });
      const { doubts } = await expectProofToClose(id);
      expect(doubts).toBe(status === "waiting" ? cents : 0);
    },
  );

  it("holds the sales while the decision waits for approval", async () => {
    const id = await createArea([{ cents: 9_000 }, {}], [{}]);
    await decide(ana(id), { line: 1, sales: [1] });
    expect(await entryOf(id)).toMatchObject({ difference_cents: -1_000 });
    await expect(decide(ana(id), { line: 2, sales: [1] })).rejects.toEqual(
      refusal("sale_taken"),
    );
    expect(await entryOf(id, 2)).toMatchObject(IN_QUEUE);
  });

  it("accepts up to three sales of one customer", async () => {
    const sales = [1, 1, 1, 1, 2].map((customer_id) => ({
      customer_id,
      cents: 3_000,
    }));
    const id = await createArea([{ cents: 9_000 }, {}], sales);
    for (const choice of [
      [1, 5],
      [1, 2, 3, 4],
    ]) {
      await expect(decide(ana(id), { line: 1, sales: choice })).rejects.toEqual(
        refusal("invalid_request"),
      );
    }
    await decide(ana(id), { line: 1, sales: [3, 1, 2] });
    expect(await entryOf(id)).toMatchObject({ status: "settled" });
    expect(await paidBy(id)).toEqual({ 1: 1, 2: 1, 3: 1, 4: null, 5: null });
  });

  it("only pays a card deposit with the whole group of that day", async () => {
    const card = {
      method: "card",
      acquirer: "DUNA",
      deposit_on: "2026-11-10",
      cents: 5_000,
      fee_cents: 100,
    };
    const id = await createArea(
      [{ memo: "DEPOSITO CARTOES DUNA", cents: 9_000 }, {}],
      [
        card,
        card,
        { ...card, acquirer: "SERRA" },
        {},
        { ...card, deposit_on: "2026-11-11" },
      ],
    );
    const choices: [number, number[]][] = [
      [1, [1]],
      [1, [1, 3]],
      [1, [1, 2, 3]],
      // Whole deposits, but of another processor or of another day.
      [1, [3]],
      [1, [5]],
      [1, [4]],
      [2, [1, 2]],
    ];
    for (const [line, sales] of choices) {
      await expect(decide(ana(id), { line, sales })).rejects.toEqual(
        refusal("invalid_request"),
      );
    }
    await decide(ana(id), { line: 1, sales: [1, 2] });
    expect(await entryOf(id)).toMatchObject({
      status: "waiting",
      difference_cents: -800,
    });
  });

  it("refuses a choice that makes no sense", async () => {
    const id = await createArea([{}, { cents: -10_000 }], [{}]);
    const elsewhere = await createArea([{}], [{ number: 77 }]);
    const choices: Choice[] = [
      { line: 1, sales: [] },
      { line: 1, sales: [1, 1] },
      // It does not exist, or it belongs to someone else.
      { line: 1, sales: [99] },
      { line: 1, sales: [77] },
      // Money that went out does not pay a sale.
      { line: 2, sales: [1] },
    ];
    for (const choice of choices) {
      await expect(decide(ana(id), choice)).rejects.toEqual(
        refusal("invalid_request"),
      );
    }
    await expect(decide(ana(id), { line: 3, sales: [1] })).rejects.toEqual(
      refusal("not_found"),
    );
    expect(await entryOf(id)).toMatchObject(IN_QUEUE);
    expect(await paidBy(elsewhere)).toEqual({ 77: null });
    expect(await history(id)).toEqual([]);
  });

  it("does not decide again what another tab has already decided", async () => {
    const id = await createArea([{}], [{}, {}]);
    await decide(ana(id), { line: 1, sales: [1] });
    await expect(decide(ana(id), { line: 1, sales: [2] })).rejects.toEqual(
      refusal("already_decided"),
    );
    expect(await paidBy(id)).toEqual({ 1: 1, 2: null });
    expect(await history(id)).toHaveLength(1);
  });

  it("knows whether the answer key agrees", async () => {
    const [area] = await sql<{ id: number; seed: number }>(
      "insert into workspaces (slug, seed) values ('a-known-month', 7) returning id, seed",
    );
    await reconcileWorkspace(area!);
    const { answers } = buildSample(area!.seed);
    const queue = await sql<{ line: number; fit_id: string }>(
      "select line, fit_id from entries where reason = 'different_amount' order by line limit 2",
    );
    const [right, wrong] = queue.map(({ line, fit_id }) => ({
      line,
      sales: (answers.get(fit_id) as { sales: number[] }).sales,
    }));
    const [other] = await sql<{ number: number }>(
      `select number from sales
        where paid_by is null and method = 'pix' and number <> all($1) limit 1`,
      [[...right!.sales, ...wrong!.sales]],
    );
    await decide(ana(area!.id), right!);
    await decide(ana(area!.id), { line: wrong!.line, sales: [other!.number] });

    const judged = await sql(
      "select line, is_right from entries where decided_by = 'analyst' order by line",
    );
    expect(judged).toEqual([
      { line: right!.line, is_right: true },
      { line: wrong!.line, is_right: false },
    ]);
  });
});

describe("leaveNote", () => {
  it("keeps the case in the queue, with the note", async () => {
    const id = await createArea([{}]);
    await leaveNote(ana(id), { line: 1, note: "  Asked the customer. " });
    expect(await entryOf(id)).toMatchObject({
      ...IN_QUEUE,
      note: "Asked the customer.",
    });
    expect(await history(id)).toEqual([
      {
        actor: "analyst",
        action: "noted",
        line: 1,
        details: { note: "Asked the customer." },
      },
    ]);
  });

  it.each(["", "   ", "x".repeat(501)])("refuses the note %j", async (note) => {
    const id = await createArea([{}]);
    await expect(leaveNote(ana(id), { line: 1, note })).rejects.toEqual(
      refusal("invalid_request"),
    );
  });
});

describe("the manager", () => {
  /** A decision with a difference, which waits for approval. */
  async function waiting() {
    const id = await createArea([{ cents: 9_000 }], [{}]);
    await decide(ana(id), { line: 1, sales: [1] });
    return id;
  }

  it("approves a decision", async () => {
    const id = await waiting();
    const event = await approve(marta(id), { line: 1, ...(await seen(id)) });
    expect(event).toBe(await lastEvent(id));
    expect(await entryOf(id)).toMatchObject({
      status: "settled",
      decided_by: "analyst",
      approved_by: "manager",
    });
    expect(await expectProofToClose(id)).toMatchObject({
      sales: 10_000,
      differences: -1_000,
      doubts: 0,
    });
    expect((await history(id)).at(-1)).toEqual({
      actor: "manager",
      action: "approved",
      line: 1,
      details: { isRight: false },
    });
  });

  it("sends a decision back, which frees the sale", async () => {
    const id = await waiting();
    await sendBack(marta(id), {
      line: 1,
      note: "R$ 10 is too much.",
      ...(await seen(id)),
    });
    expect(await entryOf(id)).toEqual({
      ...IN_QUEUE,
      reason: "name_unsure",
      note: "R$ 10 is too much.",
    });
    expect(await paidBy(id)).toEqual({ 1: null });
    expect((await history(id)).at(-1)).toEqual({
      actor: "manager",
      action: "sent_back",
      line: 1,
      details: { note: "R$ 10 is too much.", sales: [1], notSale: null },
    });
    await expectProofToClose(id);
    await decide(ana(id), { line: 1, sales: [1] });
  });

  it("reopens what the system settled", async () => {
    const id = await createArea([
      {
        status: "settled",
        reason: null,
        rule: "not_sale",
        not_sale: "bank_fee",
        decided_by: "system",
        cents: -900,
        is_right: true,
      },
    ]);
    await reopen(marta(id), { line: 1, note: "Not a fee.", seen: 0 });
    expect(await entryOf(id)).toEqual({
      ...IN_QUEUE,
      reason: null,
      note: "Not a fee.",
    });
    expect((await history(id)).at(-1)).toMatchObject({
      action: "reopened",
      details: { note: "Not a fee.", sales: [], notSale: "bank_fee" },
    });
    await expectProofToClose(id);
  });

  it("reopens what a person settled, even after approving it", async () => {
    const id = await waiting();
    await approve(marta(id), { line: 1, ...(await seen(id)) });
    await reopen(marta(id), {
      line: 1,
      note: "The customer complained.",
      ...(await seen(id)),
    });
    expect(await entryOf(id)).toMatchObject(IN_QUEUE);
    expect(await paidBy(id)).toEqual({ 1: null });
    await expectProofToClose(id);
  });

  it("has to say why", async () => {
    const id = await waiting();
    await expect(
      sendBack(marta(id), { line: 1, note: " ", ...(await seen(id)) }),
    ).rejects.toEqual(refusal("invalid_request"));
    await approve(marta(id), { line: 1, ...(await seen(id)) });
    await expect(
      reopen(marta(id), { line: 1, note: "", ...(await seen(id)) }),
    ).rejects.toEqual(refusal("invalid_request"));
  });

  it("only answers what is in the right moment", async () => {
    const id = await createArea([{}], [{}]);
    const expectRefusal = async (answers: (typeof sendBack)[], line = 1) => {
      const code = line === 1 ? "already_decided" : "not_found";
      const now = { line, note: "why", ...(await seen(id, line)) };
      for (const answer of answers) {
        await expect(answer(marta(id), now)).rejects.toEqual(refusal(code));
      }
    };
    await expectRefusal([approve, sendBack, reopen]);
    await decide(ana(id), { line: 1, sales: [1] });
    await expectRefusal([approve, sendBack]);
    await expectRefusal([approve, sendBack, reopen], 9);
  });

  it("does not answer for a decision that the page did not show", async () => {
    const id = await waiting();
    const old = { line: 1, note: "why", ...(await seen(id)) };
    // In another tab, that decision went back and gave place to a different one.
    await sendBack(marta(id), old);
    await decide(ana(id), { line: 1, notSale: "other" });
    for (const answer of [approve, sendBack]) {
      await expect(answer(marta(id), old)).rejects.toEqual(
        refusal("already_decided"),
      );
    }
    expect(await entryOf(id)).toMatchObject({ status: "waiting" });

    await approve(marta(id), { line: 1, ...(await seen(id)) });
    await expect(reopen(marta(id), old)).rejects.toEqual(
      refusal("already_decided"),
    );
    expect(await entryOf(id)).toMatchObject({ approved_by: "manager" });
  });
});

describe("who can do what", () => {
  const ACTIONS: Record<
    string,
    (context: ReturnType<typeof as>) => Promise<number>
  > = {
    decide: (context) => decide(context, { line: 1, sales: [1] }),
    note: (context) => leaveNote(context, { line: 1, note: "why" }),
    approve: (context) => approve(context, { line: 2, seen: 0 }),
    "send back": (context) =>
      sendBack(context, { line: 2, note: "why", seen: 0 }),
    reopen: (context) => reopen(context, { line: 3, note: "why", seen: 0 }),
  };
  const ALLOWED: Record<string, Actor> = {
    decide: "analyst",
    note: "analyst",
    approve: "manager",
    "send back": "manager",
    reopen: "manager",
  };
  const table = Object.keys(ACTIONS).flatMap((action) =>
    (["analyst", "manager", "auditor", "system"] as const).map((actor) => ({
      action,
      actor,
      can: ALLOWED[action] === actor,
    })),
  );

  it.each(table)("$actor, $action: $can", async ({ action, actor, can }) => {
    const id = await createArea(
      [
        {},
        { status: "waiting", decided_by: "analyst" },
        { status: "settled", decided_by: "analyst" },
      ],
      [{}],
    );
    const attempt = ACTIONS[action]!(as(id, actor));
    if (can) await attempt;
    else await expect(attempt).rejects.toEqual(refusal("forbidden"));
    expect(await history(id)).toHaveLength(can ? 1 : 0);
  });
});

describe("at the same time", () => {
  it("two decisions about one case: the first one counts", async () => {
    await warmUpPool();
    const id = await createArea([{}], [{}, {}]);
    const refused = await race(
      decide(ana(id), { line: 1, sales: [1] }),
      decide(ana(id), { line: 1, sales: [2] }),
    );
    expect(refused).toEqual(["already_decided"]);
    const taken = Object.values(await paidBy(id)).filter(Boolean);
    expect(taken).toEqual([1]);
    expect(await history(id)).toHaveLength(1);
  });

  it("two cases for one sale: it is paid once", async () => {
    await warmUpPool();
    const id = await createArea([{}, {}, {}], [{}, {}]);
    const refused = await race(
      ...[1, 2, 3].map((line) => decide(ana(id), { line, sales: [2] })),
    );
    expect(refused).toEqual(["sale_taken", "sale_taken"]);
    const [settled] = await sql<{ n: number }>(
      "select count(*) as n from entries where status = 'settled'",
    );
    expect(settled!.n).toBe(1);
    await expectProofToClose(id);
  });

  it("two cases for the same sales in a different order: no deadlock", async () => {
    await warmUpPool();
    const sales = [{ customer_id: 1 }, { customer_id: 1 }];
    const id = await createArea([{ cents: 20_000 }, { cents: 20_000 }], sales);
    const refused = await race(
      decide(ana(id), { line: 1, sales: [1, 2] }),
      decide(ana(id), { line: 2, sales: [2, 1] }),
    );
    expect(refused).toEqual(["sale_taken"]);
  });

  it("an approval and a return: only one of them happens", async () => {
    await warmUpPool();
    const id = await createArea([{ cents: 9_000 }], [{}]);
    const seen = await decide(ana(id), { line: 1, sales: [1] });
    const refused = await race(
      approve(marta(id), { line: 1, seen }),
      sendBack(marta(id), { line: 1, note: "no", seen }),
    );
    expect(refused).toEqual(["already_decided"]);
    expect(await history(id)).toHaveLength(2);
    await expectProofToClose(id);
  });
});
