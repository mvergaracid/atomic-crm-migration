import { test, expect } from "../support/fixtures";
import { adapter } from "./adapters";
import { DAY, MINUTE, WEDNESDAY, after, setClock } from "./support";

// Rules about what a user can do with a task that is already in a list.

test.beforeEach(({ world }) => {
  world.withNote = true;
});

const setup = async (
  world: import("../support/world").World,
  label: string,
  fields: Record<string, unknown> = {},
) => {
  const user = await world.createUser(label);
  const contact = await world.createContact(user.salesId, "Action", label);
  const text = `${world.token} ${label}`;
  const task = await world.createTask(contact, {
    text,
    type: "none",
    due_date: after(WEDNESDAY, DAY),
    sales_id: user.salesId,
    ...fields,
  });
  return { user, contact, text, task };
};

test("R-TASKS-06 ticking a task records done_date as now and unticking clears it", async ({
  page,
  world,
  isMobile,
}) => {
  const { user, text, task } = await setup(world, "toggle");

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openOwnTasks(page, isMobile);
  await expect(page.getByText(text)).toBeVisible();

  await adapter.toggleTask(page, text, isMobile);
  await expect
    .poll(async () => {
      const done = (await world.getTask(task.id))?.done_date;
      return done ? Math.abs(new Date(done).getTime() - WEDNESDAY.getTime()) < 5 * MINUTE : false;
    })
    .toBe(true);

  // Wait until the first update has settled before unticking.
  const checkbox = page.getByRole("checkbox").first();
  await expect(checkbox).toBeChecked();
  await expect(checkbox).toBeEnabled();
  await adapter.toggleTask(page, text, isMobile);
  await expect.poll(async () => (await world.getTask(task.id))?.done_date).toBeNull();
});

test("R-TASKS-13 postponing to tomorrow moves the due date to the next UTC day counted from now", async ({
  page,
  world,
  isMobile,
}) => {
  // Due far in the future: the new date must come from now, not from the old due date.
  const { user, text, task } = await setup(world, "tomorrow", {
    due_date: after(WEDNESDAY, 30 * DAY),
  });

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openOwnTasks(page, isMobile);
  await expect(page.getByText(text)).toBeVisible();

  await page.getByRole("button", { name: "task actions" }).click();
  await page.getByRole("menuitem", { name: "Postpone to tomorrow" }).click();

  await expect
    .poll(async () => (await world.getTask(task.id))?.due_date, { timeout: 10000 })
    .toMatch(/^2026-12-03T00:00:00/);
});

test("R-TASKS-13 postponing to next week moves the due date seven days ahead of now at UTC midnight", async ({
  page,
  world,
  isMobile,
}) => {
  const { user, text, task } = await setup(world, "nextweek", {
    due_date: after(WEDNESDAY, -3 * DAY),
  });

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openOwnTasks(page, isMobile);
  await expect(page.getByText(text)).toBeVisible();

  await page.getByRole("button", { name: "task actions" }).click();
  await page.getByRole("menuitem", { name: "Postpone to next week" }).click();

  await expect
    .poll(async () => (await world.getTask(task.id))?.due_date, { timeout: 10000 })
    .toMatch(/^2026-12-09T00:00:00/);
});

test("R-TASKS-14 deleting a task shows a notification and can be undone", async ({
  page,
  world,
  isMobile,
}) => {
  test.setTimeout(120_000);
  const { user, text, task } = await setup(world, "delete");

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openOwnTasks(page, isMobile);
  await expect(page.getByText(text)).toBeVisible();

  // Undo restores the task.
  await page.getByRole("button", { name: "task actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByText("Task deleted successfully")).toBeVisible();
  await expect(page.getByText(text)).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText(text)).toBeVisible();
  expect(await world.getTask(task.id)).not.toBeNull();

  // Without undo the task is eventually deleted for good.
  await page.getByRole("button", { name: "task actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByText("Task deleted successfully")).toBeVisible();
  await expect.poll(async () => await world.getTask(task.id), { timeout: 45000 }).toBeNull();
});

test("R-TASKS-15 a task shows its type label, nothing for none, and the raw value for an unconfigured type", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("typelabel");
  const contact = await world.createContact(user.salesId, "Type", "Label");
  const base = { due_date: after(WEDNESDAY, DAY), sales_id: user.salesId };
  const t = (label: string) => `${world.token} ${label}`;
  await world.createTask(contact, { ...base, type: "follow-up", text: t("configured") });
  await world.createTask(contact, { ...base, type: "none", text: t("plain") });
  await world.createTask(contact, { ...base, type: "mystery", text: t("unknown") });
  await world.createTask(contact, { ...base, type: null, text: t("untyped") });

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openOwnTasks(page, isMobile);
  await expect(page.getByText(t("untyped"))).toBeVisible();

  const lines = (await page.locator("body").innerText())
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim());
  const lineOf = (label: string) => lines.find((l) => l.includes(t(label)));
  expect(lineOf("configured")).toBe(`Follow-up ${t("configured")}`);
  expect(lineOf("plain")).toBe(t("plain"));
  expect(lineOf("unknown")).toBe(`mystery ${t("unknown")}`);
  expect(lineOf("untyped")).toBe(t("untyped"));
});
