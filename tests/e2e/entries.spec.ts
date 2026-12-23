import { expect, test } from "@playwright/test";
import { Visitor } from "./visitor";

test("the fields say what the page shows, also after going back", async ({
  page,
}) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await visitor.reconcile();
  await visitor.open("entries");
  const text = page.getByRole("searchbox");
  const show = page.getByRole("combobox");
  const search = async (words: string, option: string) => {
    await text.fill(words);
    await show.selectOption({ label: option });
    await visitor.button(t.entries.apply).click();
    await expect(page).toHaveURL(new RegExp(`q=${words}`));
  };
  await search("tarifa", t.rules.not_sale.label);
  await search("boleto", t.rules.late.label);

  await page.goBack();
  await expect(page).toHaveURL(/q=tarifa/);
  await expect(text).toHaveValue("tarifa");
  await expect(show).toHaveValue("not_sale");
});

test("goes through the pages, finds an entry and opens it", async ({
  page,
}) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await visitor.reconcile();
  await visitor.open("entries");
  const title = visitor.heading(t.entries.title);
  const entries = page.getByRole("table").getByRole("link");
  await expect(entries).toHaveCount(50);

  // The next page starts from its title, and not from the button at the end.
  await page.getByRole("link", { name: t.pagination.next }).press("Enter");
  await expect(page).toHaveURL(/page=2$/);
  await expect(title).toBeFocused();
  await expect(page.getByRole("row").nth(1)).toContainText("51");

  await page.getByRole("searchbox").fill("tarifa");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=tarifa/);
  await expect(entries.first()).toContainText(/tarifa/i);
  const memo = await entries.first().textContent();
  await entries.first().click();
  await expect(page.getByText(t.entry.bySystem)).toBeVisible();
  // The list stays in the document for whoever comes back, but out of sight.
  await expect(
    page.getByText(memo!, { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
});
