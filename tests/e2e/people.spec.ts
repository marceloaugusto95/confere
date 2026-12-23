import { expect, test } from "@playwright/test";
import { Visitor } from "./visitor";

test("a decision that needs approval goes through two people", async ({
  page,
  context,
}) => {
  const ana = new Visitor(page);
  const { t } = ana;
  await ana.reconcile();
  const marta = new Visitor(await context.newPage());
  await marta.page.goto(page.url());
  await marta.become("manager");
  await marta.open("approvals");
  await expect(marta.page.getByText(t.approvals.empty)).toBeVisible();

  await ana.open("review");
  await ana.openReason("different_amount");
  const refused = await ana.openLine();
  await ana.bestSale().click();
  await ana.expectNews(t.done.waits);
  const accepted = await ana.openLine();
  await ana.bestSale().click();
  await ana.expectNews(t.review.entry(accepted));

  await marta.page.reload();
  await marta.expectAccessiblePage();
  const decision = (line: string) =>
    marta.page.getByRole("article", { name: t.entry.title(line), exact: true });
  await decision(accepted)
    .getByRole("button", { name: t.approvals.approve })
    .click();
  await marta.expectNews(t.done.approved(accepted));
  await expect(decision(accepted)).toHaveCount(0);

  const reason = "The customer says it was another order";
  await decision(refused).getByRole("textbox").fill(reason);
  await decision(refused)
    .getByRole("button", { name: t.approvals.sendBack })
    .click();
  await marta.expectNews(t.done.returned(refused));
  await expect(marta.page.getByText(t.approvals.empty)).toBeVisible();

  // What Ana did last is still what she did, although Marta has answered it since then.
  const news = page.getByText(new RegExp(`^${t.review.entry(accepted)} `));
  const told = await news.textContent();
  await page.reload();
  await expect(news).toHaveText(told!);
  // The other one is back in her queue, where it was, with what Marta wrote.
  expect(await ana.openLine()).toBe(refused);
  await expect(page.getByText(reason)).toBeVisible();

  // And the history has every step.
  await ana.open("history");
  const events = page.getByRole("main").getByRole("listitem");
  await expect(events.filter({ hasText: t.history.sent_back })).toHaveCount(1);
  await expect(events.filter({ hasText: t.history.approved })).toHaveCount(1);
  await expect(events.filter({ hasText: t.history.system })).toHaveCount(1);
  await ana.expectAccessiblePage();
});

test("a page that was left open cannot approve what it did not show", async ({
  page,
  context,
}) => {
  const ana = new Visitor(page);
  const { t } = ana;
  await ana.reconcile();
  await ana.open("review");
  await ana.openReason("different_amount");
  const line = await ana.openLine();
  await ana.bestSale().click();
  await ana.expectNews(t.review.entry(line));

  const marta = new Visitor(await context.newPage());
  await marta.page.goto(page.url());
  await marta.become("manager");
  await marta.open("approvals");
  const old = new Visitor(await context.newPage());
  await old.page.goto(marta.page.url());

  await marta.page.getByRole("textbox").fill("It is another order");
  await marta.page.getByRole("button", { name: t.approvals.sendBack }).click();
  await marta.expectNews(t.done.returned(line));
  await page.reload();
  expect(await ana.openLine()).toBe(line);
  await ana.button(t.notSales.other).click();
  await ana.expectNews(t.review.entry(line));

  const approve = old.page.getByRole("button", { name: t.approvals.approve });
  await approve.click();
  await old.expectNews(t.problems.already_decided);
  // Now the page has the decision that Ana made in the meantime.
  await expect(old.page.getByRole("article")).toContainText(t.notSales.other);
  await approve.click();
  await old.expectNews(t.done.approved(line));
});

test("the manager reopens what the system had settled", async ({ page }) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await visitor.reconcile();
  await visitor.become("manager");
  await visitor.open("entries");
  await page.getByRole("combobox").selectOption({ label: t.rules.card.label });
  await visitor.button(t.entries.apply).click();
  await expect(page).toHaveURL(/show=card/);
  await page.getByRole("table").getByRole("link").first().click();
  await expect(page.getByText(t.entry.isRight)).toBeVisible();
  await visitor.expectAccessiblePage();

  await page.getByRole("textbox").fill("The processor corrected this deposit");
  await visitor.button(t.entry.toReopen).click();
  await visitor.expectNews(t.history.entry(""));
  await expect(page.getByText(t.entry.review)).toBeVisible();
  await expect(
    page.getByText("The processor corrected this deposit"),
  ).toBeVisible();
});

test("the auditor sees everything and changes nothing", async ({ page }) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await visitor.reconcile();
  await visitor.open("review");
  await visitor.openReason("different_amount");
  await visitor.bestSale().click();
  await visitor.expectNews(t.done.waits);
  await visitor.become("auditor");

  const { people, only, become } = t.area;
  const expectNoChanges = async (allowed: "analyst" | "manager") => {
    const { name } = people[allowed];
    await expect(page.getByText(only(name, people.auditor.name))).toBeVisible();
    await expect(page.getByRole("link", { name: become(name) })).toBeVisible();
    const buttons = page.getByRole("main").getByRole("button");
    for (const button of await buttons.all()) {
      // Searches are not changes.
      await expect(button).toHaveText(t.review.toSearch);
    }
    await visitor.expectAccessiblePage();
  };
  await expectNoChanges("analyst");
  await visitor.open("approvals");
  await expectNoChanges("manager");
  await visitor.open("entries");
  await page.getByRole("table").getByRole("link").first().click();
  await expect(visitor.heading(t.entry.result)).toBeVisible();
  await expectNoChanges("manager");
});
