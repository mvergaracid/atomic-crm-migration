import { test, expect } from "../support/fixtures";
import { adapter } from "./adapters";
import { MINUTE, WEDNESDAY, setClock } from "./support";

// Rules about the task creation form.

test.beforeEach(({ world }) => {
  world.withNote = true;
});

const save = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: "Save" });

const tasksWithText = async (
  world: import("../support/world").World,
  text: string,
) => {
  const { data, error } = await world.admin.from("tasks").select("*").eq("text", text);
  if (error) throw new Error(error.message);
  return data ?? [];
};

test("R-TASKS-01 an empty description is refused by the task form", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("required");
  const contact = await world.createContact(user.salesId, "Alpha", "Text");

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openNewTaskForm(page, contact, isMobile);
  await save(page).click();

  await expect(page.getByText("Required", { exact: true }).first()).toBeVisible();
  expect(await world.tasksOfContact(contact)).toHaveLength(0);
});

test("R-TASKS-01 a cleared due date keeps the last valid value and the task is saved", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("nodue");
  const contact = await world.createContact(user.salesId, "Alpha", "Due");
  const text = `${world.token} no due date`;

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openNewTaskForm(page, contact, isMobile);
  await page.getByLabel("Description").fill(text);
  await page.getByLabel("Due date").fill("");
  await page.getByLabel("Due date").blur();
  await save(page).click();

  await expect.poll(async () => (await tasksWithText(world, text)).length).toBe(1);
  await expect(page.getByText("Required", { exact: true })).toHaveCount(0);
  const [task] = await tasksWithText(world, text);
  expect(Math.abs(new Date(task.due_date).getTime() - WEDNESDAY.getTime())).toBeLessThan(
    5 * MINUTE,
  );
});

test("R-TASKS-01 a task created without a preselected contact requires choosing one", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("nocontact");
  await world.createContact(user.salesId, "Some", "Contact");
  const text = `${world.token} no contact chosen`;

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openNewTaskFormWithoutContact(page, isMobile);
  await page.getByLabel("Description").fill(text);
  await save(page).click();

  await expect(page.getByText("Required", { exact: true }).first()).toBeVisible();
  expect(await tasksWithText(world, text)).toHaveLength(0);
});

test("R-TASKS-02 a new task starts with type none, due now and assigned to the signed-in user", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("defaults");
  const other = await world.createUser("owner");
  // The contact belongs to someone else: the assignee must still be the signed-in user.
  const contact = await world.createContact(other.salesId, "Default", "Values");
  const text = `${world.token} defaults`;

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openNewTaskForm(page, contact, isMobile);

  await expect(page.getByLabel("Due date")).toHaveValue(/^2026-12-02T12:0\d/);
  await expect(page.getByRole("combobox", { name: "Type" })).toContainText("None");

  await page.getByLabel("Description").fill(text);
  await save(page).click();

  await expect.poll(async () => (await tasksWithText(world, text)).length).toBe(1);
  const [task] = await tasksWithText(world, text);
  expect(task.type).toBe("none");
  expect(task.sales_id).toBe(user.salesId);
  expect(task.contact_id).toBe(contact);
  expect(Math.abs(new Date(task.due_date).getTime() - WEDNESDAY.getTime())).toBeLessThan(
    5 * MINUTE,
  );
});

test("R-TASKS-04 creating a task from the form sets the contact's last_seen to the client's current time", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("lastseen");
  const contact = await world.createContact(user.salesId, "Last", "Seen");
  const before = (await world.getContact(contact)).last_seen as string;
  const text = `${world.token} touches last seen`;

  // The browser clock is a few days before the real time, so last_seen can only
  // change to that instant if the client sends it.
  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openNewTaskForm(page, contact, isMobile);
  await page.getByLabel("Description").fill(text);
  await save(page).click();

  await expect
    .poll(async () => {
      const seen = (await world.getContact(contact)).last_seen as string;
      return Math.abs(new Date(seen).getTime() - WEDNESDAY.getTime()) < 5 * MINUTE;
    })
    .toBe(true);
  expect((await world.getContact(contact)).last_seen).not.toBe(before);
});

test("R-TASKS-15 the task form offers the nine default types", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("types");
  const contact = await world.createContact(user.salesId, "Type", "Choices");

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openNewTaskForm(page, contact, isMobile);
  await page.getByRole("combobox", { name: "Type" }).click();

  await expect(page.getByRole("option")).toHaveCount(9);
  const options = await page.getByRole("option").allInnerTexts();
  expect(options.map((o) => o.trim())).toEqual([
    "None",
    "Email",
    "Demo",
    "Lunch",
    "Meeting",
    "Follow-up",
    "Thank you",
    "Ship",
    "Call",
  ]);
});
