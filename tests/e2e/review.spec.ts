import { expect, type Locator, type Page, test } from "@playwright/test";
import { Visitor } from "./visitor";

async function tabTo(page: Page, target: Locator, key = "Tab") {
  for (let presses = 0; presses < 60; presses += 1) {
    await page.keyboard.press(key);
    if (await target.evaluate((node) => node === document.activeElement)) {
      return;
    }
  }
  throw new Error(`${key} never got to ${target}`);
}

test("reviews with the keyboard alone, on pages that axe approves", async ({
  page,
}) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  const press = (key: string) => page.keyboard.press(key);

  await page.goto("/");
  await visitor.expectAccessiblePage();
  await tabTo(page, visitor.button(t.home.enter));
  await press("Enter");
  await expect(visitor.runButton()).toBeVisible();
  await tabTo(page, visitor.runButton());
  await press("Enter");

  // What had the focus is gone, so the reading goes on from the title.
  await expect(visitor.heading(t.overview.title)).toBeFocused();
  const toReview = page
    .getByRole("main")
    .getByRole("link", { name: t.overview.toReview, exact: true })
    .last();
  await tabTo(page, toReview);
  await press("Enter");
  await expect(visitor.heading(t.review.title)).toBeFocused();

  // This doubt always has a sale to choose. The queue is after the case, so it takes back there.
  await tabTo(page, visitor.reason("name_unsure"));
  await press("Enter");
  await expect(page.locator("#case")).toBeFocused();

  const first = await visitor.openLine();
  await tabTo(page, visitor.bestSale());
  await press("Enter");
  await visitor.expectNews(t.review.entry(first));
  expect(await visitor.openLine()).not.toBe(first);
  await visitor.expectAccessiblePage();

  // The same button is there for the next case, and a second Enter must not decide it.
  const second = await visitor.openLine();
  await tabTo(page, visitor.button(t.notSales.other));
  await press("Enter");
  await visitor.expectNews(t.review.entry(second));

  const third = await visitor.openLine();
  await tabTo(page, page.getByRole("textbox", { name: t.review.laterHint }));
  await page.keyboard.type("Asked the customer for the receipt");
  await press("Tab");
  await press("Enter");
  await visitor.expectNews(t.done.noted(third));

  // The case that was left for later is the last of the queue, which is closer from behind.
  const last = page.getByRole("complementary").getByRole("link").last();
  await tabTo(page, last, "Shift+Tab");
  await press("Enter");
  await expect(page.locator("#case")).toBeFocused();
  expect(await visitor.openLine()).toBe(third);
});

test("finds a sale that was not suggested", async ({ page }) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await visitor.reconcile();
  await visitor.open("review");
  await visitor.openReason("no_sale");
  const line = await visitor.openLine();

  await page.getByRole("searchbox").fill("maria");
  await visitor.button(t.review.toSearch).click();
  await visitor.expectFound("“maria”");
  await visitor.expectAccessiblePage();
  const searched = page.url();
  await visitor.bestSale().click();
  await visitor.expectNews(t.review.entry(line));

  // The reason that was chosen is kept for the next case.
  await expect(page).toHaveURL(/reason=no_sale/);
  await expect(page.getByRole("searchbox")).toHaveValue("");

  // The address of a case that is settled opens the next one, where nothing was searched.
  await page.goto(searched);
  expect(await visitor.openLine()).not.toBe(line);
  await expect(page.getByRole("searchbox")).toHaveValue("");
});

test("another language keeps the case and the filter", async ({ page }) => {
  const visitor = new Visitor(page);
  await visitor.reconcile();
  await visitor.open("review");
  await visitor.openReason("no_sale");
  await page.getByRole("complementary").getByRole("link").last().click();
  await expect(page).toHaveURL(/line=/);
  const address = page.url();
  const line = await visitor.openLine();

  await page.getByRole("link", { name: "pt", exact: true }).click();
  const { t } = new Visitor(page, "pt");
  await expect(page.locator("#case")).toHaveText(
    t.review.entry(line.replace(",", ".")),
  );
  expect(page.url()).toBe(address);
});

test("says so when somebody else was faster", async ({ page, context }) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await visitor.reconcile();
  await visitor.open("review");
  const other = new Visitor(await context.newPage());
  await other.page.goto(page.url());

  const line = await visitor.openLine();
  await other.button(t.notSales.other).click();
  await other.expectNews(t.review.entry(line));
  await visitor.button(t.notSales.other).click();
  await visitor.expectNews(t.problems.already_decided);
  expect(await visitor.openLine()).not.toBe(line);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("everything still works", async ({ page }) => {
    const visitor = new Visitor(page);
    const { t } = visitor;
    await visitor.reconcile();
    await visitor.open("review");
    await visitor.openReason("name_unsure");
    const line = await visitor.openLine();
    await visitor.bestSale().click();
    await expect(
      page.getByText(new RegExp(`^${t.review.entry(line)} `)),
    ).toBeVisible();

    await page.getByRole("searchbox").fill("maria");
    await visitor.button(t.review.toSearch).click();
    await visitor.expectFound("“maria”");
  });
});
