import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";
import { type Dictionary, dictionaryOf, HOME } from "@/lib/i18n";
import type { Lang } from "@/lib/lang";
import type { Role } from "@/lib/permissions";

/** What a person does on the site, in either language. */
export class Visitor {
  readonly page: Page;
  readonly t: Dictionary;
  readonly #lang: Lang;

  constructor(page: Page, lang: Lang = "en") {
    this.page = page;
    this.t = dictionaryOf(lang);
    this.#lang = lang;
  }

  /** Opens an area of their own, where nothing was matched yet. */
  async enter() {
    await this.page.goto(HOME[this.#lang]);
    await this.button(this.t.home.enter).click();
    await expect(this.heading(this.t.start.title)).toBeVisible();
  }

  runButton(): Locator {
    return this.button(
      this.t.start.run(this.#lang === "en" ? "5,000" : "5.000"),
    );
  }

  /** From the home page to the result. */
  async reconcile() {
    await this.enter();
    await this.runButton().click();
    await expect(this.heading(this.t.overview.title)).toBeVisible();
  }

  async open(page: keyof Dictionary["area"]["nav"]) {
    const { nav, pages } = this.t.area;
    await this.page
      .getByRole("navigation", { name: pages })
      .getByRole("link", { name: nav[page] })
      .click();
    await expect(this.page).toHaveURL(new RegExp(`/${page}$`));
  }

  /** The link to the cases that wait for one reason. */
  reason(name: keyof Dictionary["reasons"]): Locator {
    return this.page
      .getByRole("navigation", { name: this.t.review.reasons })
      .getByRole("link", { name: this.t.reasons[name].label });
  }

  async openReason(name: keyof Dictionary["reasons"]) {
    await this.reason(name).click();
    await expect(this.page).toHaveURL(new RegExp(`reason=${name}`));
  }

  async become(role: Role) {
    const { youAre, people } = this.t.area;
    await this.page
      .getByRole("navigation", { name: youAre })
      .getByRole("link", { name: people[role].name })
      .click();
    await expect(this.page).toHaveURL(new RegExp(`/${role}(/|$)`));
  }

  button(name: string): Locator {
    return this.page.getByRole("button", { name, exact: true });
  }

  heading(name: string): Locator {
    return this.page.getByRole("heading", { name, exact: true });
  }

  /** "This is the sale", for the best candidate of the open case. */
  bestSale(): Locator {
    return this.page
      .getByRole("button", { name: new RegExp(`^${this.t.review.choose}`) })
      .first();
  }

  /** The number of the entry that is open in the review. */
  async openLine(): Promise<string> {
    const title = await this.page.locator("#case").textContent();
    return title!.replace(this.t.review.entry(""), "").trim();
  }

  /** What the last change did, which is where the reading goes on. */
  async expectNews(text: string) {
    await expect(this.page.locator(":focus")).toContainText(text);
  }

  async expectFound(text: string) {
    await expect(
      this.page.getByRole("status").filter({ hasText: text }),
    ).toBeVisible();
  }

  async expectAccessiblePage() {
    const { violations } = await new AxeBuilder({ page: this.page }).analyze();
    expect(
      violations.map(({ id, nodes }) => ({
        id,
        where: nodes.map((node) => node.target.join(" ")),
      })),
    ).toEqual([]);

    const small = await this.page
      .locator("a, button, summary, input:visible, select")
      .evaluateAll((targets) =>
        targets
          .filter((target) => {
            const { width, height } = target.getBoundingClientRect();
            return width > 0 && Math.min(width, height) < 24;
          })
          .map((target) => target.textContent),
      );
    expect(small, "targets smaller than 24 by 24 pixels").toEqual([]);

    // A screen reader only announces what changes in a region it already knows.
    const unknown = await this.page
      .getByRole("status", { includeHidden: true })
      .evaluateAll(
        (regions) =>
          regions.filter((node) => getComputedStyle(node).display === "none")
            .length,
      );
    expect(unknown, "regions that will not be announced").toBe(0);

    const sideways = await this.page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(sideways, "pixels to scroll sideways").toBeLessThanOrEqual(0);
  }
}
