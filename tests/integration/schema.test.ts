import { beforeEach, describe, expect, it } from "vitest";
import { type Actor, inWorkspace } from "@/lib/db";
import { sql, startWithCleanDatabase } from "./helpers";

startWithCleanDatabase();

const HERE = 1;
const ELSEWHERE = 2;

/** One entry in each status, in two areas. Sale 13 is still open. */
beforeEach(async () => {
  for (const workspace of [HERE, ELSEWHERE]) {
    await sql("insert into workspaces (slug, seed) values ($1, 7)", [
      `area-number-${workspace}`,
    ]);
    await sql(
      `insert into entries (workspace_id, line, fit_id, posted_on, cents, memo, status, reason, rule, decided_by) values
         ($1, 1, 'f1', '2026-11-03', 5000, 'PIX', 'review', 'name_unsure', null, null),
         ($1, 2, 'f2', '2026-11-03', 5000, 'PIX', 'waiting', 'name_unsure', null, 'analyst'),
         ($1, 3, 'f3', '2026-11-03', 5000, 'PIX', 'settled', null, 'payer', 'system'),
         ($1, 4, 'f4', '2026-11-03', 100000, 'PIX', 'review', 'no_sale', null, null),
         ($1, 5, 'f5', '2026-11-03', 100001, 'PIX', 'review', 'no_sale', null, null),
         ($1, 6, 'f6', '2026-11-03', -100001, 'TARIFA', 'review', 'no_sale', null, null),
         ($1, 7, 'f7', '2026-11-03', -900, 'TARIFA', 'review', 'no_sale', null, null)`,
      [workspace],
    );
    await sql(
      `insert into sales (workspace_id, number, sold_on, customer_id, customer, method, cents, paid_by) values
         ($1, 12, '2026-11-02', 1, 'Ana Lima', 'pix', 5000, 3),
         ($1, 13, '2026-11-02', 2, 'Bia Reis', 'pix', 5000, null)`,
      [workspace],
    );
    await sql(
      "insert into events (workspace_id, actor, action) values ($1, 'system', 'reconciled')",
      [workspace],
    );
  }
});

const as = (actor: Actor, text: string, workspaceId = HERE) =>
  inWorkspace({ workspaceId, actor }, (client) => client.query(text));

const DENIED = { code: "42501" };
const CHECK_VIOLATED = { code: "23514" };
/** Either of the two: only the order of the checks changes. */
const REFUSED = { code: expect.stringMatching(/^(42501|23514)$/) };

describe("isolation", () => {
  it.each(["workspaces", "entries", "sales", "events"])(
    "shows only the rows of its own area in %s",
    async (table) => {
      const column = table === "workspaces" ? "id" : "workspace_id";
      const { rows } = await as(
        "analyst",
        `select distinct ${column} as area from ${table}`,
      );
      expect(rows).toEqual([{ area: HERE }]);
    },
  );

  it("shows nothing when no area is informed", async () => {
    for (const table of ["workspaces", "entries", "sales", "events"]) {
      const { rows } = await inWorkspace(
        { workspaceId: HERE, actor: "analyst" },
        async (client) => {
          await client.query("select set_config('app.workspace', '', true)");
          return client.query(`select * from ${table}`);
        },
      );
      expect(rows).toEqual([]);
    }
  });

  it("refuses to write in another area", async () => {
    await expect(
      as(
        "system",
        `insert into sales (workspace_id, number, sold_on, customer_id, customer, method, cents)
         values (${ELSEWHERE}, 99, '2026-11-02', 1, 'Ana Lima', 'pix', 5000)`,
      ),
    ).rejects.toMatchObject(DENIED);

    const { rowCount } = await as(
      "analyst",
      `update entries set note = 'mine now' where workspace_id = ${ELSEWHERE}`,
    );
    expect(rowCount).toBe(0);
  });
});

describe("who can change what", () => {
  const CHANGES: Record<string, { by: Actor[]; text: string }> = {
    "import an entry": {
      by: ["system"],
      text: `insert into entries (workspace_id, line, fit_id, posted_on, cents, memo, status, reason)
             values (${HERE}, 8, 'f8', '2026-11-03', 1, 'PIX', 'review', 'no_sale')`,
    },
    "import a sale": {
      by: ["system"],
      text: `insert into sales (workspace_id, number, sold_on, customer_id, customer, method, cents)
             values (${HERE}, 14, '2026-11-02', 1, 'Ana Lima', 'pix', 5000)`,
    },
    "store the report": {
      by: ["system"],
      text: `update workspaces set report = '{}'`,
    },
    "decide a case": {
      by: ["analyst"],
      text: "update entries set status = 'settled', decided_by = 'analyst' where line = 1",
    },
    "leave a note": {
      by: ["analyst"],
      text: "update entries set note = 'asked the customer', noted_at = now() where line = 1",
    },
    "approve a decision": {
      by: ["manager"],
      text: "update entries set status = 'settled', approved_by = 'manager' where line = 2",
    },
    "send a decision back": {
      by: ["manager"],
      text: "update entries set status = 'review', decided_by = null, note = 'why?' where line = 2",
    },
    "reopen a settled entry": {
      by: ["manager"],
      text: `update entries set status = 'review', rule = null, decided_by = null, note = 'wrong sale' where line = 3`,
    },
    "hold an open sale": {
      by: ["analyst"],
      text: "update sales set paid_by = 1 where number = 13",
    },
    "move a sale that is already paid": {
      by: [],
      text: "update sales set paid_by = 1 where number = 12",
    },
    "release a sale": {
      by: ["manager"],
      text: "update sales set paid_by = null where number = 12",
    },
  };
  const ACTORS: Actor[] = ["system", "analyst", "manager", "auditor"];
  const table = Object.entries(CHANGES).flatMap(([change, { by, text }]) =>
    ACTORS.map((actor) => ({ actor, change, text, can: by.includes(actor) })),
  );

  it.each(table)("$actor, $change: $can", async ({ actor, text, can }) => {
    const changed = await as(actor, text).then(
      ({ rowCount }) => rowCount,
      (error: { code?: string }) => {
        expect(error).toMatchObject(DENIED);
        return 0;
      },
    );
    expect(changed).toBe(can ? 1 : 0);
  });

  it.each(ACTORS)("%s only writes history in their own name", async (actor) => {
    const write = (name: string) =>
      as(
        actor,
        `insert into events (workspace_id, actor, action, line) values (${HERE}, '${name}', 'noted', 1)`,
      );
    for (const name of ACTORS) {
      if (name === actor && actor !== "auditor") {
        await expect(write(name)).resolves.toMatchObject({ rowCount: 1 });
      } else {
        await expect(write(name)).rejects.toMatchObject(REFUSED);
      }
    }
  });
});

describe("what nobody can change", () => {
  it.each([
    "update entries set cents = 1",
    "update entries set posted_on = '2026-01-01'",
    "update entries set memo = ''",
    "update entries set fit_id = 'x'",
    "update sales set cents = 1",
    "update sales set customer = 'x'",
    "update events set action = 'noted'",
    "update workspaces set seed = 1",
    "delete from entries",
    "delete from sales",
    "delete from events",
    "delete from workspaces",
    "truncate events",
  ])("%s", async (text) => {
    for (const actor of ["system", "analyst", "manager", "auditor"] as const) {
      await expect(as(actor, text)).rejects.toMatchObject(DENIED);
    }
  });
});

describe("two pairs of eyes", () => {
  const settle = (line: number, more = "") =>
    as(
      "analyst",
      `update entries set status = 'settled', decided_by = 'analyst'${more} where line = ${line}`,
    );
  const wait = (line: number, more = "") =>
    as(
      "analyst",
      `update entries set status = 'waiting', decided_by = 'analyst'${more} where line = ${line}`,
    );

  it("lets the analyst settle a clear case alone", async () => {
    await expect(settle(1)).resolves.toMatchObject({ rowCount: 1 });
    await expect(settle(4)).resolves.toMatchObject({ rowCount: 1 });
    await expect(settle(7, ", not_sale = 'bank_fee'")).resolves.toMatchObject({
      rowCount: 1,
    });
  });

  it.each([
    ["a difference", 1, ", difference_cents = -1"],
    ["more than R$ 1,000.00 coming in", 5, ""],
    ["more than R$ 1,000.00 going out", 6, ", not_sale = 'own_transfer'"],
    ["money that came in marked as not a sale", 1, ", not_sale = 'other'"],
  ])("asks for approval for %s", async (_, line, more) => {
    await expect(settle(line, more)).rejects.toMatchObject({
      ...CHECK_VIOLATED,
      constraint: "entries_need_approval",
    });
    await expect(wait(line, more)).resolves.toMatchObject({ rowCount: 1 });

    const approved = await as(
      "manager",
      `update entries set status = 'settled', approved_by = 'manager' where line = ${line}`,
    );
    expect(approved.rowCount).toBe(1);
  });

  it("does not let the analyst approve, not even in the name of the manager", async () => {
    for (const name of ["analyst", "manager"]) {
      await expect(
        settle(5, `, approved_by = '${name}'`),
      ).rejects.toMatchObject(DENIED);
    }
  });

  it("does not let the manager decide in the place of the analyst", async () => {
    await expect(
      as(
        "manager",
        "update entries set status = 'settled', decided_by = 'manager', approved_by = 'manager' where line = 2",
      ),
    ).rejects.toMatchObject(CHECK_VIOLATED);
  });
});

describe("what makes no sense is refused", () => {
  it.each([
    "status = 'settled'",
    "status = 'waiting'",
    "status = 'done', decided_by = 'analyst'",
    "decided_by = 'analyst'",
    "difference_cents = 5",
    "not_sale = 'other'",
    "reason = null",
    "is_right = true",
  ])("a case in the queue with %s", async (change) => {
    await expect(
      as("analyst", `update entries set ${change} where line = 1`),
    ).rejects.toMatchObject(CHECK_VIOLATED);
  });

  it("the same FITID twice in one area", async () => {
    await expect(
      as(
        "system",
        `insert into entries (workspace_id, line, fit_id, posted_on, cents, memo, status, reason)
         values (${HERE}, 9, 'f1', '2026-11-03', 1, 'PIX', 'review', 'no_sale')`,
      ),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("a sale paid by an entry that does not exist", async () => {
    await expect(
      as("analyst", "update sales set paid_by = 999 where number = 13"),
    ).rejects.toMatchObject({ code: "23503" });
  });
});

it("deletes everything together with the area", async () => {
  await sql("delete from workspaces where id = $1", [HERE]);
  for (const table of ["entries", "sales", "events"]) {
    expect(await sql(`select distinct workspace_id from ${table}`)).toEqual([
      { workspace_id: ELSEWHERE },
    ]);
  }
});
