import { execFileSync } from "node:child_process";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  asOwner,
  directConnectionString,
  getPool,
  inWorkspace,
} from "@/lib/db";
import { migrate } from "../../scripts/migrate.ts";
import { sql, warmUpPool } from "./helpers";

const fail = (client: PoolClient, code: string) =>
  client.query(
    `do $$ begin raise exception 'forced' using errcode = '${code}'; end $$`,
  );

/**
 * The database went to sleep while this server was frozen. Another process does
 * it, and this one waits without noticing that its connections are gone.
 */
function dropEveryConnection() {
  const script = `
    import pg from "pg";
    const client = new pg.Client(process.env.DATABASE_URL_UNPOOLED);
    await client.connect();
    await client.query(
      "select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()",
    );
    await client.end();`;
  execFileSync(process.execPath, ["--input-type=module", "--eval", script]);
}

const visit = <T>(work: (client: PoolClient) => Promise<T>) =>
  inWorkspace({ workspaceId: 1, actor: "analyst" }, work);

beforeAll(async () => {
  await sql("create table if not exists scratch (value text)");
  await sql("grant select, insert on scratch to confere_app");
});

afterAll(async () => {
  await sql("drop table scratch");
  await getPool().end();
});

describe("inWorkspace", () => {
  it("runs with the role of the app, only until the end of the transaction", async () => {
    const inside = await visit(async (client) => {
      const { rows } = await client.query(
        `select current_user as "user", current_setting('app.workspace') as workspace, current_setting('app.role') as actor`,
      );
      return rows[0];
    });
    expect(inside).toEqual({
      user: "confere_app",
      workspace: "1",
      actor: "analyst",
    });

    const { max } = getPool().options;
    const after = await Promise.all(
      Array.from({ length: max }, () =>
        sql(
          `select current_user as "user", current_setting('app.workspace', true) as workspace, pg_sleep(0.05)::text`,
        ),
      ),
    );
    for (const [row] of after) {
      expect(row).toMatchObject({ user: "postgres" });
      expect(row!.workspace || null).toBeNull();
    }
  });

  it("undoes everything when the work fails", async () => {
    await expect(
      visit(async (client) => {
        await client.query("insert into scratch values ('half done')");
        throw new Error("stop");
      }),
    ).rejects.toThrow("stop");

    expect(await sql("select * from scratch")).toEqual([]);
  });

  it("repeats a transaction that Postgres aborted because of contention", async () => {
    let attempts = 0;
    const result = await visit(async (client) => {
      attempts += 1;
      if (attempts < 3) await fail(client, "40P01");
      return "done";
    });

    expect(result).toBe("done");
    expect(attempts).toBe(3);
  });

  it("gives up after three aborted attempts", async () => {
    let attempts = 0;
    await expect(
      visit(async (client) => {
        attempts += 1;
        await fail(client, "40001");
      }),
    ).rejects.toMatchObject({ code: "40001" });

    expect(attempts).toBe(3);
  });

  it("does not repeat any other error", async () => {
    let attempts = 0;
    await expect(
      visit(async (client) => {
        attempts += 1;
        await fail(client, "23505");
      }),
    ).rejects.toMatchObject({ code: "23505" });

    expect(attempts).toBe(1);
  });

  it("starts even when every connection of the pool is dead", async () => {
    await warmUpPool();
    dropEveryConnection();
    const alive = visit(async (client) => {
      const { rows } = await client.query("select 1 as alive");
      return rows;
    });
    expect(await alive).toEqual([{ alive: 1 }]);
  });

  it("does not repeat half-done work when the connection drops, and does not crash", async () => {
    let attempts = 0;
    await expect(
      visit((client) => {
        attempts += 1;
        return client.query(
          "reset role; select pg_terminate_backend(pg_backend_pid()), pg_sleep(5)",
        );
      }),
    ).rejects.toThrow();
    expect(attempts).toBe(1);

    expect(await sql("select 1 as alive")).toEqual([{ alive: 1 }]);
  });
});

describe("asOwner", () => {
  it("answers even when every connection of the pool is dead", async () => {
    await warmUpPool();
    dropEveryConnection();
    expect(await asOwner("select 1 as alive")).toEqual([{ alive: 1 }]);
  });
});

describe("migrate", () => {
  it("applies nothing the second time", async () => {
    expect(await migrate(directConnectionString())).toEqual([]);
  });
});
