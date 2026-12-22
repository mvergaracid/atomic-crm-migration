import { expect, type Locator, type Page } from "@playwright/test";
import type { TestUser } from "../../support/world";

export interface DealFormFields {
  name?: string;
  description?: string;
  /** Company name, as listed in the company picker. */
  company?: string;
  /** Contact display names, as listed in the contact picker. */
  contacts?: string[];
  /** Category labels. */
  categories?: string[];
  amount?: string;
  /** Typed as the date field accepts it (YYYY-MM-DD). */
  closingDate?: string;
  /** Stage label. */
  stage?: string;
}

/**
 * Everything a UI rule test needs to know about one front end. The tests never
 * branch on the adapter: they call these functions and assert on behavior.
 * The Angular adapter must offer the same functions; only the way to reach a
 * screen or find an element may differ.
 */
export interface Adapter {
  name: string;
  /** Signs the user in and waits until the signed-in app is shown. */
  login(page: Page, user: TestUser): Promise<void>;
  /** Screen with the signed-in user's own tasks (dashboard on desktop, /tasks on mobile). */
  openOwnTasks(page: Page, isMobile: boolean): Promise<void>;
  /** Screen with the tasks of one contact. */
  openContactTasks(page: Page, contactId: number, isMobile: boolean): Promise<void>;
  /** Opens the new task form with the contact preselected. */
  openNewTaskForm(page: Page, contactId: number, isMobile: boolean): Promise<void>;
  /** Opens the new task form from a screen that has no contact (the contact must be chosen). */
  openNewTaskFormWithoutContact(page: Page, isMobile: boolean): Promise<void>;
  /** Ticks or unticks a task the way the viewport allows (checkbox on desktop, row tap on mobile). */
  toggleTask(page: Page, text: string, isMobile: boolean): Promise<void>;

  // ---- contacts (desktop only in this batch) ----

  /** Opens the new contact form and waits until it is shown. */
  openNewContactForm(page: Page): Promise<void>;
  /** Opens the edit form of a contact and waits until its fields are shown. */
  openEditContact(page: Page, id: number): Promise<void>;
  /** Opens the contact page (the "show" screen). */
  openContact(page: Page, id: number): Promise<void>;
  /** Opens the contacts list. */
  openContactList(page: Page): Promise<void>;
  /**
   * Imports a CSV file of contacts from the contacts list and returns the completion message
   * ("Import complete. Imported N records, with M errors"). Desktop only.
   */
  importContactsCsv(page: Page, csv: string): Promise<string>;

  // ---- deals (desktop only: the deals pages are not available on mobile) ----

  /** Opens the Kanban board and waits until it has finished loading. */
  openBoard(page: Page): Promise<void>;
  /** Opens the new deal form directly. */
  openNewDealForm(page: Page): Promise<void>;
  /** Opens the deal page (the "show" dialog over the board). */
  openDeal(page: Page, id: number): Promise<void>;
  /** Opens the edit form of a deal. */
  openEditDeal(page: Page, id: number): Promise<void>;
  /** The board column with the given stage label (heading plus its cards). */
  boardColumn(page: Page, stageLabel: string): Locator;
  /** A deal card of the board, found by (part of) its text. */
  dealCard(page: Page, text: string | RegExp): Locator;
  /**
   * Drags a card with the keyboard-equivalent gesture: `columns` steps to the right
   * (negative: left) and `rows` steps down (negative: up) from where it starts. The move
   * ends where the board would drop the card after those steps.
   */
  moveCard(
    page: Page,
    card: Locator,
    steps: { columns?: number; rows?: number },
  ): Promise<void>;
  /** Fills the fields of the deal form that is open (create or edit); omitted fields are left alone. */
  fillDealForm(page: Page, fields: DealFormFields): Promise<void>;
  /** Presses the save button of the open deal form. */
  saveDealForm(page: Page): Promise<void>;
  /** Starts dragging a card and cancels the drag (drop nowhere). */
  dragAndCancel(page: Page, card: Locator): Promise<void>;
  /** Lifts and drops a card without moving it. */
  dropInPlace(page: Page, card: Locator): Promise<void>;

  // ---- settings (administrators, desktop) ----

  /** Opens the settings page and waits until the deal sections are shown. */
  openSettings(page: Page): Promise<void>;
  /** Removes the item at `index` (0-based, in display order) of the stage or category list. */
  removeSettingsItem(page: Page, kind: "stage" | "category", index: number): Promise<void>;
  /** Adds an item to the stage or category list; `index` is the position it will take. */
  addSettingsItem(
    page: Page,
    kind: "stage" | "category",
    index: number,
    label: string,
  ): Promise<void>;
  /** Toggles a stage in the "pipeline statuses" selector, found by its label. */
  togglePipelineStatus(page: Page, stageLabel: string): Promise<void>;
  /** Presses the save button of the settings page. */
  saveSettings(page: Page): Promise<void>;

  // ---- dashboard ----

  /** Opens the dashboard (home) and waits until the deals chart is drawn. */
  openDashboard(page: Page): Promise<void>;
  /** Visible text of the dashboard, used to assert that a widget is not there. */
  dashboardText(page: Page): Promise<string>;
  /**
   * Hovers every drawn bar of the revenue chart and returns the tooltip text of each one,
   * for example "Mar: +$1,000.00".
   */
  chartTooltips(page: Page): Promise<string[]>;

  // ---- CSV import ----

  /**
   * Imports a CSV file from the deals page and waits for the completion message,
   * which is returned (for example "Import complete. Imported 3 records, with 1 errors").
   */
  importDealsCsv(page: Page, csv: string): Promise<string>;
}

export const reactAdapter: Adapter = {
  name: "react",

  async login(page, user) {
    // Wait for "load" so the form is hydrated before typing (a click before hydration
    // would submit the native form and reload the page).
    await page.goto("/");
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password").fill(user.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeHidden({
      timeout: 40000,
    });
  },

  async openOwnTasks(page, isMobile) {
    await page.goto(isMobile ? "/#/tasks" : "/#/");
  },

  async openContactTasks(page, contactId, isMobile) {
    // The app uses hash routing (links are "#/contacts/1/show").
    await page.goto(
      isMobile
        ? `/#/contacts/${contactId}/show?tab=tasks`
        : `/#/contacts/${contactId}/show`,
    );
  },

  async openNewTaskForm(page, contactId, isMobile) {
    await this.openContactTasks(page, contactId, isMobile);
    // The contact has no tasks: mobile shows the empty state button, desktop the aside button.
    await page.getByRole("button", { name: "Add task" }).click();
  },

  async openNewTaskFormWithoutContact(page, isMobile) {
    if (isMobile) {
      await page.goto("/#/tasks");
      await page.getByRole("button", { name: "Create", exact: true }).click();
      await page.getByRole("menuitem", { name: "Task" }).click();
    } else {
      await page.goto("/#/");
      await page.getByRole("button", { name: "Create task" }).click();
    }
  },

  async toggleTask(page, text, isMobile) {
    if (isMobile) {
      await page.getByText(text).click();
    } else {
      const row = page.getByText(text).locator("xpath=ancestor::div[.//*[@role='checkbox']][1]");
      await row.getByRole("checkbox").click();
    }
  },

  async openNewContactForm(page) {
    await page.goto("/#/contacts/create");
    await page.getByLabel("First name").waitFor();
  },

  async openEditContact(page, id) {
    await page.goto(`/#/contacts/${id}`);
    await page.getByLabel("First name").waitFor();
  },

  async openContact(page, id) {
    await page.goto(`/#/contacts/${id}/show`);
    await page.getByRole("heading", { name: "Personal info" }).waitFor();
  },

  async openContactList(page) {
    await page.goto("/#/contacts");
    // Desktop list with contacts: the filter sidebar has the name search box (the contacts
    // list has no "Add filter" menu; that belongs to the deals list).
    await page.getByRole("textbox", { name: "Search name, company..." }).waitFor();
  },

  async importContactsCsv(page, csv) {
    await page.goto("/#/contacts");
    // The empty state and the list toolbar can both offer the button.
    await page.getByRole("button", { name: "Import CSV" }).first().click();
    await page
      .getByRole("dialog")
      .locator('input[type="file"]')
      .setInputFiles({ name: "contacts.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.getByRole("button", { name: "Start import" }).click();
    const done = page.getByText(/Import complete\. Imported \d+ records/);
    await done.waitFor({ timeout: 30000 });
    return (await done.first().innerText()).trim();
  },

  async openBoard(page) {
    await page.goto("/#/deals");
    await page.getByRole("button", { name: "Add filter" }).waitFor();
  },

  async openNewDealForm(page) {
    await page.goto("/#/deals/create");
    await page.getByRole("dialog").waitFor();
  },

  async openDeal(page, id) {
    await page.goto(`/#/deals/${id}/show`);
    await page.getByRole("dialog").waitFor();
  },

  async openEditDeal(page, id) {
    await page.goto(`/#/deals/${id}`);
    await page.getByRole("dialog").waitFor();
  },

  boardColumn(page, stageLabel) {
    // heading -> its wrapper -> the column that also holds the cards
    return page
      .getByRole("heading", { name: stageLabel, level: 3, exact: true })
      .locator("xpath=../..");
  },

  dealCard(page, text) {
    // A text is matched as a whole word sequence: "d1" must not match "d10".
    const name =
      typeof text === "string"
        ? new RegExp(`${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`)
        : text;
    return page.getByRole("button", { name });
  },

  async moveCard(page, card, { columns = 0, rows = 0 }) {
    await card.focus();
    await page.keyboard.press("Space");
    // The drag library animates each step; long drags use a shorter pause between steps.
    const pause = Math.abs(columns) + Math.abs(rows) > 10 ? 40 : 250;
    const horizontal = columns > 0 ? "ArrowRight" : "ArrowLeft";
    for (let i = 0; i < Math.abs(columns); i++) {
      await page.keyboard.press(horizontal);
      await page.waitForTimeout(pause);
    }
    const vertical = rows > 0 ? "ArrowDown" : "ArrowUp";
    for (let i = 0; i < Math.abs(rows); i++) {
      await page.keyboard.press(vertical);
      await page.waitForTimeout(pause);
    }
    await page.waitForTimeout(250);
    await page.keyboard.press("Space");
  },

  async fillDealForm(page, fields) {
    const dialog = page.getByRole("dialog").first();
    if (fields.name !== undefined) await dialog.getByLabel("Name").fill(fields.name);
    if (fields.description !== undefined) {
      await dialog.getByLabel("Description").fill(fields.description);
    }
    if (fields.company !== undefined) {
      await dialog.getByRole("combobox", { name: "Company" }).click();
      await page.getByRole("option", { name: fields.company }).click();
    }
    // The contact and category pickers list their options inline; Escape would close the
    // whole form, so a click on the form title is used to leave them.
    for (const contact of fields.contacts ?? []) {
      await dialog.getByRole("combobox").nth(1).click();
      await page.getByRole("option", { name: contact }).click();
      await dialog.getByRole("heading", { level: 2 }).click();
    }
    for (const category of fields.categories ?? []) {
      await dialog.getByRole("combobox").nth(2).click();
      await page.getByRole("option", { name: category }).click();
      await dialog.getByRole("heading", { level: 2 }).click();
    }
    if (fields.amount !== undefined) await dialog.getByLabel("Budget").fill(fields.amount);
    if (fields.closingDate !== undefined) {
      await dialog.getByLabel("Expected closing date").fill(fields.closingDate);
    }
    if (fields.stage !== undefined) {
      await dialog.getByRole("combobox", { name: "Stage" }).click();
      await page.getByRole("option", { name: fields.stage, exact: true }).click();
    }
  },

  async saveDealForm(page) {
    await page.getByRole("dialog").first().getByRole("button", { name: "Save" }).click();
  },

  async dragAndCancel(page, card) {
    await card.focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(250);
    await page.keyboard.press("Escape");
  },

  async dropInPlace(page, card) {
    await card.focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(250);
    await page.keyboard.press("Space");
  },

  async openSettings(page) {
    await page.goto("/#/settings");
    await page.getByRole("heading", { name: "Stages" }).waitFor();
  },

  async removeSettingsItem(page, kind, index) {
    const source = kind === "stage" ? "dealStages" : "dealCategories";
    await page.locator(`.button-remove-${source}-${index}`).click();
  },

  async addSettingsItem(page, kind, index, label) {
    const source = kind === "stage" ? "dealStages" : "dealCategories";
    await page.locator(`.button-add-${source}`).click();
    await page.locator(`input[name="${source}.${index}.label"]`).fill(label);
  },

  async togglePipelineStatus(page, stageLabel) {
    await page.getByRole("button", { name: stageLabel, exact: true }).click();
  },

  async saveSettings(page) {
    await page.getByRole("button", { name: "Save", exact: true }).click();
  },

  async openDashboard(page) {
    await page.goto("/#/");
    // The app caches what it loaded at sign-in: reload so the dashboard reads the data and
    // the configuration the test has just prepared.
    await page.reload();
    await page.getByRole("heading", { name: "Upcoming tasks" }).waitFor();
  },

  async dashboardText(page) {
    return page.locator("body").innerText();
  },

  async chartTooltips(page) {
    const chart = page.locator("svg").filter({ has: page.locator("rect") }).last();
    // A chart whose amounts are not numbers draws no bar: report that as "no tooltips".
    try {
      await chart.waitFor({ timeout: 5000 });
    } catch {
      return [];
    }
    const rects = chart.locator("rect");
    const count = await rects.count();
    const tooltips: string[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < count; i++) {
      const rect = rects.nth(i);
      const box = await rect.boundingBox();
      if (!box || box.width < 1 || box.height < 1) continue;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const strong = page.locator("strong").filter({ hasText: /:\s*$/ }).first();
      try {
        await strong.waitFor({ timeout: 1500 });
      } catch {
        continue;
      }
      const text = await strong.evaluate((el) => (el.parentElement as HTMLElement).innerText);
      const clean = text.replace(/\s+/g, " ").trim();
      // A bar can answer for more than one rect (the tooltip of the previous bar may still be
      // on screen): a tooltip text is reported once. Tests use different amounts per bar.
      if (seen.has(clean)) continue;
      seen.add(clean);
      tooltips.push(clean);
      // Wait for the tooltip to go away so it is not read again for the next bar.
      await page.mouse.move(0, 0);
      await strong.waitFor({ state: "detached", timeout: 3000 }).catch(() => undefined);
    }
    return tooltips;
  },

  async importDealsCsv(page, csv) {
    await page.goto("/#/deals");
    // The empty state and the list toolbar can both offer the button.
    await page.getByRole("button", { name: "Import CSV" }).first().click();
    await page
      .getByRole("dialog")
      .locator('input[type="file"]')
      .setInputFiles({ name: "deals.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.getByRole("button", { name: "Start import" }).click();
    const done = page.getByText(/Import complete\. Imported \d+ records/);
    await done.waitFor({ timeout: 30000 });
    return (await done.first().innerText()).trim();
  },
};
