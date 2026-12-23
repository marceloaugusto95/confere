import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { Visitor } from "./visitor";

async function download(page: Page, name: string): Promise<string> {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name, exact: true }).click(),
  ]);
  return readFile(await file.path(), "utf8");
}

test("the statement and the results can be downloaded", async ({ page }) => {
  const visitor = new Visitor(page, "pt");
  const { t } = visitor;
  await visitor.enter();
  const statement = await download(page, t.start.download);
  expect(statement).toMatch(/^OFXHEADER/);
  expect(statement.match(/<STMTTRN>/g)).toHaveLength(5_000);

  await visitor.runButton().click();
  await expect(visitor.heading(t.overview.title)).toBeVisible();
  const { files } = t.overview;
  expect(await download(page, files.statement)).toBe(statement);

  const entries = (await download(page, files.entries)).trimEnd().split("\r\n");
  expect(entries).toHaveLength(5_001);
  expect(entries[0]).toBe(`\uFEFF${t.csv.entries.join(";")}`);
  expect(entries[1]).toMatch(/^1;2026-11-0\d;[^;]+;-?\d+,\d\d;/);

  const sales = (await download(page, files.sales)).trimEnd().split("\r\n");
  expect(sales.length).toBeGreaterThan(6_000);
  expect(sales[0]).toBe(`\uFEFF${t.csv.sales.join(";")}`);
});
