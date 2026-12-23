import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { testDatabaseUrl } from "../integration/test-database";
import { Visitor } from "./visitor";

const OVER = "/w/an-area-that-is-over/analyst/review";

test("an area that is over offers a new one", async ({ page }) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await page.goto(OVER);
  await expect(visitor.heading(t.closed.title)).toBeVisible();
  await visitor.expectAccessiblePage();

  await visitor.button(t.home.enter).click();
  await expect(visitor.runButton()).toBeVisible();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("an area that is over still offers a new one", async ({ page }) => {
    const visitor = new Visitor(page);
    const { t } = visitor;
    await page.goto(OVER);
    await expect(visitor.heading(t.closed.title)).toBeVisible();
    await visitor.button(t.home.enter).click();
    await expect(visitor.runButton()).toBeVisible();
  });
});

test("an area that ends while it is open says so", async ({ page }) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await visitor.reconcile();
  await visitor.open("review");
  await endArea(new URL(page.url()).pathname.split("/")[2]!);

  await visitor.button(t.notSales.other).click();
  await expect(visitor.heading(t.closed.title)).toBeFocused();
});

/** What the clean-up does after a day. */
async function endArea(slug: string) {
  const client = new Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  await client.query("delete from workspaces where slug = $1", [slug]);
  await client.end();
}

test("addresses that make no sense do not break the site", async ({ page }) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await visitor.reconcile();
  const base = page.url();

  await page.goto(`${base}/review?line=abc&reason=nothing&done=-1&problem=x`);
  await expect(page.locator("#case")).toBeVisible();
  await page.goto(`${base}/entries?page=999999&show=nothing&q=%00%27`);
  await expect(visitor.heading(t.entries.title)).toBeVisible();
  for (const wrong of [
    `${base}/entries/5001`,
    `${base}/entries/none`,
    base.replace("analyst", "owner"),
    "/no/such/page",
  ]) {
    const response = await page.goto(wrong);
    expect(response?.status(), wrong).toBe(404);
    // The area itself is still open.
    await expect(visitor.heading(t.missing.title), wrong).toBeVisible();
  }
});

test("a wrong address is answered in the language of the visitor", async ({
  page,
}) => {
  const visitor = new Visitor(page, "pt");
  await page.goto("/no/such/page");
  await page.getByRole("link", { name: "pt", exact: true }).click();
  await expect(visitor.heading(visitor.t.missing.title)).toBeVisible();
});
