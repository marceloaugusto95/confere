import { describe, expect, it } from "vitest";
import { type Actor, inWorkspace } from "@/lib/db";
import { approve, decide, leaveNote, reopen, sendBack } from "@/lib/decisions";
import { type Filters, readFilters } from "@/lib/filters";
import { reconcileWorkspace } from "@/lib/import";
import {
  type Client,
  exportEntries,
  exportSales,
  getCase,
  getChange,
  getEntry,
  getOverview,
  getQueue,
  listApprovals,
  listEntries,
  listEvents,
  PAGE_SIZE,
} from "@/lib/queries";
import { enterWorkspace } from "@/lib/workspaces";
import { createArea, lastEvent, sql, startWithCleanDatabase } from "./helpers";

startWithCleanDatabase();

const as = (workspaceId: number, actor: Actor) => ({ workspaceId, actor });

/** Reads as somebody who can only look. */
const look = <T>(id: number, work: (client: Client) => Promise<T>) =>
  inWorkspace(as(id, "auditor"), work);

const filters = (more: Partial<Filters> = {}) => ({
  ...readFilters({}),
  ...more,
});

const linesOf = (items: { line: number | null }[]) =>
  items.map(({ line }) => line);

const bySystem = {
  status: "settled",
  reason: null,
  rule: "reference",
  decided_by: "system",
  is_right: true,
};

describe("getOverview", () => {
  it("counts what each side did, and the sales that nobody paid", async () => {
    const id = await createArea(
      [
        bySystem,
        { ...bySystem, is_right: false },
        { cents: 9_000 },
        {},
        {},
        { cents: -500, memo: "AJUSTE" },
      ],
      [{ paid_by: 1 }, { paid_by: 2 }, {}, {}, { cents: 7_000 }],
    );
    await decide(as(id, "analyst"), { line: 3, sales: [3] });
    await decide(as(id, "analyst"), { line: 4, sales: [4] });
    await decide(as(id, "analyst"), { line: 6, notSale: "bank_fee" });

    const overview = await look(id, getOverview);
    expect(overview).toMatchObject({
      system: { settled: 2, wrong: 1 },
      // This small area is not in the answer key, so everything disagrees.
      people: { settled: 2, wrong: 2 },
      waiting: 1,
      review: 1,
      open: { count: 1, cents: 7_000 },
    });
    expect(overview.proof.total).toBe(overview.proof.statement);
  });

  it("says zero for an area without anything", async () => {
    const id = await createArea([]);
    expect(await look(id, getOverview)).toMatchObject({
      system: { settled: 0, wrong: 0 },
      people: { settled: 0, wrong: 0 },
      waiting: 0,
      review: 0,
      open: { count: 0, cents: 0 },
      proof: { total: 0, statement: 0 },
    });
  });
});

describe("the queue", () => {
  it("leaves the cases with a note for last", async () => {
    const id = await createArea([{}, bySystem, {}, {}, { reason: "no_sale" }]);
    await leaveNote(as(id, "analyst"), { line: 3, note: "Asked." });
    await leaveNote(as(id, "analyst"), { line: 1, note: "Asked." });
    const { cases, total } = await look(id, (c) => getQueue(c, null));
    expect(linesOf(cases)).toEqual([4, 5, 3, 1]);
    expect(total).toBe(4);
  });

  it("can be narrowed to one reason, and always counts them all", async () => {
    const id = await createArea([
      {},
      { reason: "no_sale" },
      bySystem,
      { reason: "no_sale" },
    ]);
    await reopen(as(id, "manager"), {
      line: 3,
      note: "Check it.",
      seen: 0,
    });
    const queue = await look(id, (client) => getQueue(client, "no_sale"));
    expect(linesOf(queue.cases)).toEqual([2, 4]);
    expect(queue.total).toBe(4);
    expect(queue.counts).toEqual({ name_unsure: 1, no_sale: 2, reopened: 1 });

    const reopened = await look(id, (client) => getQueue(client, "reopened"));
    expect(reopened.cases).toMatchObject([{ line: 3, note: "Check it." }]);
  });
});

describe("getCase", () => {
  it("brings the entry and the open sales that could explain it", async () => {
    const id = await createArea(
      [{}, { ...bySystem, memo: "PIX RECEBIDO ANA LIMA PEDIDO 2" }],
      [{ customer: "Maria Silva" }, { paid_by: 2 }, { customer: "Rui Dias" }],
    );
    const found = await look(id, (client) => getCase(client, 1, ""));
    expect(found).toMatchObject({
      entry: { line: 1, status: "review", reason: "name_unsure" },
      candidates: [
        { sales: [{ number: 1 }], name: "same" },
        { sales: [{ number: 3 }], name: "other" },
      ],
      found: null,
      twins: [],
    });
  });

  it("searches the other open sales", async () => {
    const id = await createArea(
      [{}, bySystem],
      [
        { customer: "José Prado", cents: 77_000, sold_on: "2026-10-20" },
        { customer: "José Prado", cents: 77_000, paid_by: 2 },
      ],
    );
    const found = await look(id, (client) => getCase(client, 1, "jose"));
    expect(found!.candidates).toEqual([]);
    expect(found!.found).toMatchObject({
      total: 1,
      closest: [{ sales: [{ number: 1 }] }],
    });
  });

  it("points to the entry that had already paid", async () => {
    const memo = "PIX RECEBIDO MARIA SILVA PEDIDO 1";
    const id = await createArea(
      [
        { ...bySystem, memo },
        { memo, reason: "paid_twice" },
        // Another text, but it cites the same order.
        { memo: "PIX RECEBIDO M SILVA PEDIDO 1", reason: "paid_twice" },
        // The same text without an order. This one is still open.
        { reason: "no_sale" },
        {},
      ],
      [{ paid_by: 1 }],
    );
    const twinsOf = async (line: number) =>
      linesOf((await look(id, (client) => getCase(client, line, "")))!.twins);
    expect(await twinsOf(2)).toEqual([1]);
    expect(await twinsOf(3)).toEqual([1]);
    expect(await twinsOf(5)).toEqual([]);
  });

  it("does not open what is not in the queue", async () => {
    const id = await createArea([bySystem]);
    expect(await look(id, (client) => getCase(client, 1, ""))).toBeNull();
    expect(await look(id, (client) => getCase(client, 9, ""))).toBeNull();
  });
});

describe("listApprovals", () => {
  it("shows each decision that waits, with its sales", async () => {
    const id = await createArea(
      [{ cents: 9_000 }, {}, { memo: "PIX RECEBIDO RUI DIAS" }],
      [{}, { customer: "Rui Dias" }],
    );
    const third = await decide(as(id, "analyst"), {
      line: 3,
      notSale: "other",
    });
    const first = await decide(as(id, "analyst"), { line: 1, sales: [1] });
    expect(await look(id, listApprovals)).toMatchObject([
      {
        line: 1,
        differenceCents: -1_000,
        sales: [{ number: 1 }],
        lastEvent: first,
      },
      { line: 3, notSale: "other", sales: [], lastEvent: third },
    ]);
    await approve(as(id, "manager"), { line: 1, seen: first });
    expect(linesOf(await look(id, listApprovals))).toEqual([3]);
  });
});

describe("listEntries", () => {
  it("goes through every entry once, page by page", async () => {
    const total = PAGE_SIZE * 2 + 3;
    const id = await createArea([]);
    await sql(
      `insert into entries (workspace_id, line, fit_id, posted_on, cents, memo, status, reason)
       select $1, n, n, '2026-11-10', 100, 'PIX RECEBIDO', 'review', 'no_sale'
         from generate_series(1, $2::int) n`,
      [id, total],
    );
    const seen: (number | null)[] = [];
    for (const page of [1, 2, 3]) {
      const list = await look(id, (c) => listEntries(c, filters({ page })));
      expect(list).toMatchObject({ page, pages: 3, total });
      seen.push(...linesOf(list.items));
    }
    expect(seen).toEqual(Array.from({ length: total }, (_, at) => at + 1));

    // Past the end, the last page is what makes sense.
    const last = await look(id, (c) => listEntries(c, filters({ page: 99 })));
    expect(last).toMatchObject({ page: 3, pages: 3 });
    expect(last.items).toHaveLength(3);
  });

  it("finds by the description or by the amount", async () => {
    const id = await createArea([
      { memo: "PIX RECEBIDO JOSE CONCEICAO", cents: 12_990 },
      { memo: "TARIFA 100% EXTRATO", cents: -12_990 },
      { memo: "PIX RECEBIDO RUI_DIAS", cents: 5 },
    ]);
    const find = async (q: string) =>
      linesOf((await look(id, (c) => listEntries(c, filters({ q })))).items);
    expect(await find("josé conceição")).toEqual([1]);
    expect(await find("129,90")).toEqual([1, 2]);
    expect(await find("-129.90")).toEqual([2]);
    // These mean nothing special here.
    expect(await find("100%")).toEqual([2]);
    expect(await find("%")).toEqual([2]);
    expect(await find("_")).toEqual([3]);
    expect(await find("999,999,999.99")).toEqual([]);
    expect(await find("' or 1=1 --")).toEqual([]);
  });

  it("shows only what was asked for", async () => {
    const id = await createArea(
      [
        bySystem,
        { ...bySystem, rule: "payer", is_right: false },
        {},
        { cents: 9_000 },
        {},
      ],
      [{}, {}],
    );
    await decide(as(id, "analyst"), { line: 4, sales: [1] });
    await decide(as(id, "analyst"), { line: 5, sales: [2] });
    const show = async (wanted: Filters["show"]) =>
      linesOf(
        (await look(id, (c) => listEntries(c, filters({ show: wanted }))))
          .items,
      );
    expect(await show("reference")).toEqual([1]);
    expect(await show("payer")).toEqual([2]);
    expect(await show("late")).toEqual([]);
    expect(await show("review")).toEqual([3]);
    expect(await show("waiting")).toEqual([4]);
    expect(await show("people")).toEqual([4, 5]);
    // Neither decision is in the answer key of this made-up area.
    expect(await show("wrong")).toEqual([2, 4, 5]);
  });

  it("has one empty page when nothing fits", async () => {
    const id = await createArea([]);
    expect(await look(id, (c) => listEntries(c, filters()))).toEqual({
      items: [],
      total: 0,
      page: 1,
      pages: 1,
    });
  });
});

describe("getEntry", () => {
  it("tells the whole story of one entry", async () => {
    const id = await createArea([{ cents: 9_000 }, {}], [{}, {}]);
    await leaveNote(as(id, "analyst"), { line: 1, note: "Asked." });
    await decide(as(id, "analyst"), { line: 2, sales: [2] });
    const seen = await decide(as(id, "analyst"), { line: 1, sales: [1] });
    await approve(as(id, "manager"), { line: 1, seen });
    expect(await look(id, (client) => getEntry(client, 1))).toMatchObject({
      line: 1,
      lastEvent: await lastEvent(id),
      cents: 9_000,
      status: "settled",
      decidedBy: "analyst",
      approvedBy: "manager",
      differenceCents: -1_000,
      note: "Asked.",
      sales: [{ number: 1, customer: "Maria Silva" }],
      events: [
        { action: "approved", actor: "manager" },
        { action: "decided", actor: "analyst", details: { sales: [1] } },
        { action: "noted", actor: "analyst" },
      ],
    });
    expect(await look(id, (client) => getEntry(client, 3))).toBeNull();
  });

  it("says that nothing happened to what only the system touched", async () => {
    const id = await createArea([bySystem]);
    expect(await look(id, (client) => getEntry(client, 1))).toMatchObject({
      events: [],
      lastEvent: 0,
    });
  });
});

describe("getChange", () => {
  it("tells what a change did, whatever came after it", async () => {
    const id = await createArea([{ cents: 9_000 }], [{}]);
    const seen = await decide(as(id, "analyst"), { line: 1, sales: [1] });
    await sendBack(as(id, "manager"), { line: 1, note: "No.", seen });
    expect(await look(id, (client) => getChange(client, seen))).toMatchObject({
      actor: "analyst",
      action: "decided",
      line: 1,
      details: { sales: [1], waits: true, isRight: false },
    });
  });

  it("only knows the changes of its own area", async () => {
    const id = await createArea([{}]);
    const elsewhere = await createArea([{}]);
    const event = await leaveNote(as(elsewhere, "analyst"), {
      line: 1,
      note: "Asked.",
    });
    expect(await look(id, (client) => getChange(client, event))).toBeNull();

    const [imported] = await sql<{ id: number }>(
      `insert into events (workspace_id, actor, action)
       values ($1, 'system', 'reconciled') returning id`,
      [id],
    );
    expect(
      await look(id, (client) => getChange(client, imported!.id)),
    ).toBeNull();
  });
});

describe("listEvents", () => {
  it("goes from the newest to the oldest, with the entry of each one", async () => {
    const id = await createArea([{}, { cents: 5 }]);
    await sql(
      `insert into events (workspace_id, actor, action, details)
       values ($1, 'system', 'reconciled', '{"settled": 0, "doubts": 2}')`,
      [id],
    );
    for (let count = 0; count < PAGE_SIZE; count += 1) {
      await leaveNote(as(id, "analyst"), { line: 2, note: `Note ${count}` });
    }
    const first = await look(id, (client) => listEvents(client, 1));
    expect(first).toMatchObject({ page: 1, pages: 2, total: PAGE_SIZE + 1 });
    expect(first.items[0]).toMatchObject({
      action: "noted",
      line: 2,
      cents: 5,
      memo: "PIX RECEBIDO MARIA SILVA",
      details: { note: `Note ${PAGE_SIZE - 1}` },
    });
    const last = await look(id, (client) => listEvents(client, 2));
    expect(last.items).toMatchObject([
      { action: "reconciled", line: null, cents: null, memo: null },
    ]);
  });
});

describe("an area that was just reconciled", () => {
  it("opens fast, although the database only knows the older ones", async () => {
    for (let older = 1; older <= 2; older += 1) {
      await reconcileWorkspace(await enterWorkspace(undefined));
    }
    await sql("analyze entries, sales");
    const { id, seed } = await enterWorkspace(undefined);
    await reconcileWorkspace({ id, seed });

    const start = performance.now();
    await look(id, getOverview);
    const [first] = (await look(id, (client) => getQueue(client, null))).cases;
    await look(id, (client) => getCase(client, first!.line, ""));
    await look(id, (client) => listEntries(client, filters()));
    await look(id, exportSales);
    // It takes some 0.1 s. Comparing every sale with every entry takes 5 s.
    expect(performance.now() - start).toBeLessThan(1_500);
  });
});

describe("the files to download", () => {
  it("have every entry and every sale, and add up to the statement", async () => {
    const area = await enterWorkspace(undefined);
    const { statement, sales: sold } = await reconcileWorkspace(area);
    const [entries, sales] = await look(area.id, async (client) => [
      await exportEntries(client),
      await exportSales(client),
    ]);
    expect(entries).toHaveLength(5000);
    expect(sales).toHaveLength(sold.count);
    expect(linesOf(entries)).toEqual(entries.map((_, index) => index + 1));

    // Whoever opens both files can redo the proof.
    const paid = new Map<number, number>();
    for (const { paidBy, cents, feeCents } of sales) {
      if (paidBy === null) continue;
      paid.set(paidBy, (paid.get(paidBy) ?? 0) + cents - feeCents);
    }
    const settled = entries.filter(({ status }) => status === "settled");
    const mismatches = settled.filter(
      ({ line, cents, notSale, differenceCents }) =>
        cents !== (notSale ? cents : (paid.get(line) ?? 0) + differenceCents),
    );
    expect(mismatches).toEqual([]);
    expect(entries.reduce((sum, { cents }) => sum + cents, 0)).toBe(
      statement.cents,
    );
  });
});
