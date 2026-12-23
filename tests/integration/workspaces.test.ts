import { describe, expect, it } from "vitest";
import {
  cleanUp,
  enterWorkspace,
  findWorkspace,
  MAX_OPEN,
} from "@/lib/workspaces";
import { sql, startWithCleanDatabase, warmUpPool } from "./helpers";

startWithCleanDatabase();

const slugs = async () =>
  (await sql<{ slug: string }>("select slug from workspaces order by id")).map(
    ({ slug }) => slug,
  );

/** Areas that were last used so many minutes ago. */
const openAreas = (count: number, minutes = 0) =>
  sql(
    `insert into workspaces (slug, seed, last_used_at)
     select 'open-' || $2::int || '-' || n, n, now() - $2::int * interval '1 minute'
       from generate_series(1, $1) n`,
    [count, minutes],
  );

const expire = (slug: string) =>
  sql("update workspaces set expires_at = now() where slug = $1", [slug]);

describe("enterWorkspace", () => {
  it("opens an area for 24 hours, at an address that nobody can guess", async () => {
    const one = await enterWorkspace(undefined);
    const two = await enterWorkspace(undefined);
    expect(one).toMatchObject({ report: null });
    expect(one.slug).toMatch(/^[a-z0-9]{14}$/);
    expect(two.slug).not.toBe(one.slug);
    expect(two.seed).not.toBe(one.seed);

    const hours = (one.expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeCloseTo(24, 1);
  });

  it("brings the visitor back to the same area", async () => {
    const area = await enterWorkspace(undefined);
    expect(await enterWorkspace(area.slug)).toEqual(area);
    expect(await slugs()).toEqual([area.slug]);
  });

  it("opens another one when the last is over or never existed", async () => {
    const old = await enterWorkspace(undefined);
    await expire(old.slug);
    expect((await enterWorkspace(old.slug)).slug).not.toBe(old.slug);
    expect((await enterWorkspace("nothing")).slug).not.toBe("nothing");
  });

  it("makes room by closing the area that has been idle the longest", async () => {
    await openAreas(MAX_OPEN - 2);
    await openAreas(1, 61);
    await openAreas(1, 90);
    const { slug } = await enterWorkspace(undefined);

    const open = await slugs();
    expect(open).toHaveLength(MAX_OPEN);
    expect(open).toContain(slug);
    expect(open).toContain("open-61-1");
    expect(open).not.toContain("open-90-1");
  });

  it("closes one idle area for each visitor who arrives at the same time", async () => {
    await warmUpPool();
    await openAreas(MAX_OPEN - 5);
    await openAreas(5, 61);
    const areas = await Promise.all(
      Array.from({ length: 5 }, () => enterWorkspace(undefined)),
    );
    expect(new Set(areas.map(({ slug }) => slug)).size).toBe(5);
  });

  it("never closes an area that was used in the last hour", async () => {
    await openAreas(MAX_OPEN, 59);
    await expect(enterWorkspace(undefined)).rejects.toMatchObject({
      code: "full",
    });
    expect(await slugs()).toHaveLength(MAX_OPEN);
  });

  it("does not count the areas that are over", async () => {
    await openAreas(MAX_OPEN);
    await expire("open-0-1");
    await enterWorkspace(undefined);
    expect(await slugs()).toHaveLength(MAX_OPEN + 1);
  });
});

describe("findWorkspace", () => {
  it("finds an open area, and only by its whole address", async () => {
    const area = await enterWorkspace(undefined);
    expect(await findWorkspace(area.slug)).toEqual(area);
    expect(await findWorkspace(area.slug.slice(1))).toBeNull();
    for (const wrong of ["%", "", "\0", "a b", "x".repeat(10_000)]) {
      expect(await findWorkspace(wrong)).toBeNull();
    }
    await expire(area.slug);
    expect(await findWorkspace(area.slug)).toBeNull();
  });

  it("remembers that the area is in use", async () => {
    await openAreas(1, 50);
    await findWorkspace("open-50-1");
    const [row] = await sql<{ minutes: number }>(
      "select extract(epoch from now() - last_used_at)::float / 60 as minutes from workspaces",
    );
    expect(row!.minutes).toBeLessThan(1);
  });
});

describe("cleanUp", () => {
  it("deletes at most three areas that are over, the oldest first", async () => {
    await openAreas(6);
    await sql(
      `update workspaces set expires_at = now() - seed * interval '1 minute'
        where seed <= 4`,
    );
    await cleanUp();
    expect(await slugs()).toEqual(["open-0-1", "open-0-5", "open-0-6"]);
    await cleanUp();
    expect(await slugs()).toEqual(["open-0-5", "open-0-6"]);
    await cleanUp();
    expect(await slugs()).toEqual(["open-0-5", "open-0-6"]);
  });
});
