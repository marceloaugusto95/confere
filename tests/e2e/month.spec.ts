import { expect, test } from "@playwright/test";
import { LANGS } from "@/lib/lang";
import { Visitor } from "./visitor";

for (const lang of LANGS) {
  test(`reconciles a month, in ${lang}`, async ({ page }) => {
    const visitor = new Visitor(page, lang);
    const { t } = visitor;
    await visitor.enter();
    await visitor.expectAccessiblePage();
    await visitor.runButton().click();

    await expect(visitor.heading(t.overview.title)).toBeVisible();
    await expect(page.getByText(t.overview.proof.closes)).toBeVisible();
    const settled = page.getByText(/5[.,]000/).first();
    await expect(settled).toHaveText(/^4[.,][89]\d\d /);
    await visitor.expectAccessiblePage();

    // Nothing is matched twice: the result is there when the visitor comes back.
    const result = await settled.textContent();
    await page.goto(lang === "en" ? "/" : "/pt");
    await visitor.button(t.home.enter).click();
    await expect(visitor.heading(t.overview.title)).toBeVisible();
    await expect(settled).toHaveText(result!);

    for (const name of ["review", "approvals", "entries", "history"] as const) {
      await visitor.open(name);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        t.area.nav[name],
      );
      await visitor.expectAccessiblePage();
    }
  });
}

test("changes the language and stays on the same page", async ({ page }) => {
  const visitor = new Visitor(page);
  await visitor.reconcile();
  await visitor.open("entries");
  const address = page.url();
  await page.getByRole("link", { name: "pt", exact: true }).click();

  const { t } = new Visitor(page, "pt");
  await expect(visitor.heading(t.entries.title)).toBeVisible();
  expect(page.url()).toBe(address);
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
});
