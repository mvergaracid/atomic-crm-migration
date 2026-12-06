import { expect, type Page } from "@playwright/test";
import type { TestUser } from "../../support/world";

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
};
