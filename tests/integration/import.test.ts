import { describe, expect, it } from "vitest";
import { inWorkspace } from "@/lib/db";
import { parseOfx } from "@/lib/ofx";
import { reconcileWorkspace } from "@/lib/import";
import { getProof } from "@/lib/queries";
import { buildSample } from "@/lib/sample/build";
import { enterWorkspace, findWorkspace } from "@/lib/workspaces";
import { sql, startWithCleanDatabase } from "./helpers";

startWithCleanDatabase();

const count = async (what: string) =>
  (await sql<{ n: number }>(`select count(*) as n from ${what}`))[0]!.n;

/** In this month, one person pays the price that a namesake owed. */
const SEED_WITH_A_MISTAKE = 39 * 104_729;

async function openArea(seed = 7) {
  const area = await enterWorkspace(undefined);
  await sql("update workspaces set seed = $1", [seed]);
  return { ...area, seed };
}

describe("reconcileWorkspace", () => {
  it("stores the statement, the sales and what became of each entry", async () => {
    const area = await openArea();
    const report = await reconcileWorkspace(area);
    const sample = buildSample(area.seed);
    const entries = parseOfx(sample.statement);

    expect(report).toMatchObject({
      statement: {
        entries: 5000,
        cents: entries.reduce((sum, { cents }) => sum + cents, 0),
        bytes: sample.statement.length,
      },
      sales: { count: sample.sales.length },
    });
    expect((await findWorkspace(area.slug))!.report).toEqual(report);

    const { settled, doubts } = report.presets.balanced;
    expect(settled + doubts).toBe(5000);
    expect(await count("entries where status = 'settled'")).toBe(settled);
    expect(await count("entries where status = 'review'")).toBe(doubts);
    expect(await count("sales")).toBe(sample.sales.length);
    expect(await count("sales where paid_by is not null")).toBeGreaterThan(
      6000,
    );

    const [stored] = await sql(
      `select line, fit_id as "fitId", posted_on as date, cents, memo from entries where line = 4321`,
    );
    expect(stored).toEqual(entries[4320]);
    expect(await sql("select actor, action, details from events")).toEqual([
      {
        actor: "system",
        action: "reconciled",
        details: { settled, doubts },
      },
    ]);
  });

  it("adds up to the last cent", async () => {
    const area = await openArea();
    await reconcileWorkspace(area);
    const proof = await inWorkspace(
      { workspaceId: area.id, actor: "auditor" },
      getProof,
    );
    expect(proof.total).toBe(proof.statement);
    expect(proof.sales).toBeGreaterThan(100_000_000);
    expect(proof.cardFees).toBeLessThan(0);
    expect(proof.charges).toBeGreaterThan(0);
    expect(proof.differences).toBe(0);
    expect(proof.doubts).toBeGreaterThan(0);
  });

  it("marks its own mistakes", async () => {
    const report = await reconcileWorkspace(
      await openArea(SEED_WITH_A_MISTAKE),
    );
    expect(report.presets.balanced.wrong).toBe(1);
    expect(await count("entries where is_right = false")).toBe(1);
    expect(await count("entries where is_right")).toBe(
      report.presets.balanced.settled - 1,
    );
    expect(report.presets.strict.wrong).toBe(0);
    expect(report.presets.loose.wrong).toBeGreaterThan(100);
  });

  it("reconciles once, even with two clicks at the same time", async () => {
    const area = await openArea();
    const reports = await Promise.all([
      reconcileWorkspace(area),
      reconcileWorkspace(area),
      reconcileWorkspace(area),
    ]);
    expect(reports[1]).toEqual(reports[0]);
    expect(reports[2]).toEqual(reports[0]);
    expect(await count("entries")).toBe(5000);
    expect(await count("events")).toBe(1);
  });

  it("leaves nothing behind when it fails halfway", async () => {
    const area = await openArea();
    const last = buildSample(area.seed).sales.at(-1)!;
    await sql(
      `insert into sales (workspace_id, number, sold_on, customer_id, customer, method, cents)
       values ($1, $2, '2026-11-01', 1, 'In the way', 'pix', 1)`,
      [area.id, last.number],
    );
    await expect(reconcileWorkspace(area)).rejects.toMatchObject({
      code: "23505",
    });
    expect(await count("entries")).toBe(0);
    expect(await count("sales")).toBe(1);
    expect(await count("events")).toBe(0);
    expect((await findWorkspace(area.slug))!.report).toBeNull();
  });

  it("refuses an area that no longer exists", async () => {
    const area = await openArea();
    await sql("delete from workspaces");
    await expect(reconcileWorkspace(area)).rejects.toMatchObject({
      code: "not_found",
    });
  });
});
