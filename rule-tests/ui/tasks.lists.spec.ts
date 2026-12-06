import { test, expect } from "../support/fixtures";
import { adapter } from "./adapters";
import {
  DAY,
  FRIDAY,
  HOUR,
  MINUTE,
  SATURDAY,
  WEDNESDAY,
  after,
  sectionsOf,
  setClock,
  visibleSections,
} from "./support";

// Rules about what the task lists show and how they group it.

test.beforeEach(({ world }) => {
  world.withNote = true;
});

test("R-TASKS-07 completed tasks are drawn struck through and pending ones are not", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("strike");
  const contact = await world.createContact(user.salesId, "Strike", "Through");
  await world.createTask(contact, {
    text: `${world.token} finished`,
    type: "none",
    due_date: after(WEDNESDAY, DAY),
    done_date: after(WEDNESDAY, -MINUTE),
    sales_id: user.salesId,
  });
  await world.createTask(contact, {
    text: `${world.token} open`,
    type: "none",
    due_date: after(WEDNESDAY, DAY),
    sales_id: user.salesId,
  });

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openOwnTasks(page, isMobile);

  const isStruck = (text: string) =>
    page.getByText(text).evaluate((el) => {
      for (let node: Element | null = el; node; node = node.parentElement) {
        if (getComputedStyle(node).textDecorationLine.includes("line-through"))
          return true;
      }
      return false;
    });

  await expect(page.getByText(`${world.token} open`)).toBeVisible();
  expect(await isStruck(`${world.token} finished`)).toBe(true);
  expect(await isStruck(`${world.token} open`)).toBe(false);
});

test("R-TASKS-08 the lists keep pending tasks and tasks completed less than 5 minutes ago", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("recent");
  const contact = await world.createContact(user.salesId, "Recent", "Done");
  const base = {
    type: "none",
    due_date: after(WEDNESDAY, DAY),
    sales_id: user.salesId,
  };
  await world.createTask(contact, { ...base, text: `${world.token} pending` });
  await world.createTask(contact, {
    ...base,
    text: `${world.token} done one minute ago`,
    done_date: after(WEDNESDAY, -1 * MINUTE),
  });
  await world.createTask(contact, {
    ...base,
    text: `${world.token} done ten minutes ago`,
    done_date: after(WEDNESDAY, -10 * MINUTE),
  });

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openOwnTasks(page, isMobile);

  await expect(page.getByText(`${world.token} pending`)).toBeVisible();
  await expect(page.getByText(`${world.token} done one minute ago`)).toBeVisible();
  await expect(page.getByText(`${world.token} done ten minutes ago`)).toHaveCount(0);
});

test("R-TASKS-09 tasks are grouped by due date into overdue, today, tomorrow, this week and later (Wednesday)", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("groups");
  const contact = await world.createContact(user.salesId, "Groups", "Contact");
  const t = (label: string, due: string | null) => ({
    text: `${world.token} ${label}`,
    type: "none",
    due_date: due,
    sales_id: user.salesId,
  });
  await world.createTask(contact, t("yesterday", after(WEDNESDAY, -DAY)));
  await world.createTask(contact, t("laterToday", after(WEDNESDAY, HOUR)));
  await world.createTask(contact, t("nextDay", after(WEDNESDAY, DAY)));
  await world.createTask(contact, t("friday", after(WEDNESDAY, 2 * DAY)));
  await world.createTask(contact, t("nextMonday", after(WEDNESDAY, 5 * DAY)));
  await world.createTask(contact, t("noDueDate", null));

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openOwnTasks(page, isMobile);
  await expect(page.getByText(`${world.token} friday`)).toBeVisible();

  const labels = ["yesterday", "laterToday", "nextDay", "friday", "nextMonday", "noDueDate"];
  const found = await sectionsOf(
    page,
    labels.map((l) => `${world.token} ${l}`),
  );
  expect(found).toEqual({
    [`${world.token} yesterday`]: "Overdue",
    [`${world.token} laterToday`]: "Today",
    [`${world.token} nextDay`]: "Tomorrow",
    [`${world.token} friday`]: "This week",
    [`${world.token} nextMonday`]: "Later",
    [`${world.token} noDueDate`]: "Overdue",
  });
});

test("R-TASKS-09 on a Saturday the 'This week' section is never shown", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("saturday");
  const contact = await world.createContact(user.salesId, "Sat", "Contact");
  const t = (label: string, due: string) => ({
    text: `${world.token} ${label}`,
    type: "none",
    due_date: due,
    sales_id: user.salesId,
  });
  await world.createTask(contact, t("sunday", after(SATURDAY, DAY)));
  await world.createTask(contact, t("monday", after(SATURDAY, 2 * DAY)));
  await world.createTask(contact, t("tuesday", after(SATURDAY, 3 * DAY)));

  await setClock(page, SATURDAY);
  await adapter.login(page, user);
  await adapter.openOwnTasks(page, isMobile);
  await expect(page.getByText(`${world.token} monday`)).toBeVisible();

  const found = await sectionsOf(page, [
    `${world.token} sunday`,
    `${world.token} monday`,
    `${world.token} tuesday`,
  ]);
  expect(found).toEqual({
    [`${world.token} sunday`]: "Tomorrow",
    [`${world.token} monday`]: "Later",
    [`${world.token} tuesday`]: "Later",
  });
  expect(await visibleSections(page)).not.toContain("This week");
});

test("R-TASKS-10 a contact's task list shows 'This week' on Wednesday and never on Friday", async ({
  page,
  world,
  isMobile,
}) => {
  test.skip(!isMobile, "the sectioned contact task list only exists on mobile");
  const user = await world.createUser("friday");
  const contact = await world.createContact(user.salesId, "Week", "Contact");
  const text = `${world.token} end of week`;

  // Wednesday: a task due on Friday is 'This week'.
  await world.createTask(contact, {
    text,
    type: "none",
    due_date: after(WEDNESDAY, 2 * DAY),
    sales_id: user.salesId,
  });
  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openContactTasks(page, contact, isMobile);
  await expect(page.getByText(text)).toBeVisible();
  expect((await sectionsOf(page, [text]))[text]).toBe("This week");

  // Friday: the range is empty, so the section does not appear, in the contact list or the general one.
  await page.clock.setSystemTime(FRIDAY);
  await world.admin
    .from("tasks")
    .update({ due_date: after(FRIDAY, DAY) })
    .eq("contact_id", contact);
  await adapter.openContactTasks(page, contact, isMobile);
  // A hash-only navigation to the same screen keeps cached data: reload to refetch.
  await page.reload();
  await expect(page.getByText(text)).toBeVisible();
  expect((await sectionsOf(page, [text]))[text]).toBe("Tomorrow");
  expect(await visibleSections(page)).not.toContain("This week");

  await adapter.openOwnTasks(page, isMobile);
  await expect(page.getByText(text)).toBeVisible();
  expect(await visibleSections(page)).not.toContain("This week");
});

test("R-TASKS-11 the general list shows only my tasks while a contact's list shows everyone's", async ({
  page,
  world,
  isMobile,
}) => {
  const me = await world.createUser("me");
  const colleague = await world.createUser("colleague");
  const contact = await world.createContact(me.salesId, "Shared", "Contact");
  const base = { type: "none", due_date: after(WEDNESDAY, DAY) };
  await world.createTask(contact, { ...base, text: `${world.token} mine`, sales_id: me.salesId });
  await world.createTask(contact, {
    ...base,
    text: `${world.token} theirs`,
    sales_id: colleague.salesId,
  });

  await setClock(page, WEDNESDAY);
  await adapter.login(page, me);

  await adapter.openOwnTasks(page, isMobile);
  await expect(page.getByText(`${world.token} mine`)).toBeVisible();
  await expect(page.getByText(`${world.token} theirs`)).toHaveCount(0);

  await adapter.openContactTasks(page, contact, isMobile);
  await expect(page.getByText(`${world.token} mine`)).toBeVisible();
  await expect(page.getByText(`${world.token} theirs`)).toBeVisible();
});

test("R-TASKS-11 only the first 1000 tasks by due date are requested, completed ones included", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("limit");
  const contact = await world.createContact(user.salesId, "Limit", "Contact");
  const longAgo = "2020-01-01T00:00:00.000Z";
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    contact_id: contact,
    text: `${world.token} old done ${i}`,
    type: "none",
    due_date: longAgo,
    done_date: longAgo,
    sales_id: user.salesId,
  }));
  const inserted = await world.admin.from("tasks").insert(rows);
  expect(inserted.error).toBeNull();
  await world.createTask(contact, {
    text: `${world.token} pending but beyond the limit`,
    type: "none",
    due_date: after(WEDNESDAY, DAY),
    sales_id: user.salesId,
  });

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openOwnTasks(page, isMobile);

  // The pending task sorts after 1000 completed ones, so it never reaches the list.
  await expect(page.getByText("Tasks added to your contacts will appear here.")).toBeVisible();
  await expect(page.getByText(`${world.token} pending but beyond the limit`)).toHaveCount(0);
});

test("R-TASKS-12 each section shows 5 tasks on desktop and 10 on mobile, and 'Load more' adds 10", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("paging");
  const contact = await world.createContact(user.salesId, "Paging", "Contact");
  for (let i = 1; i <= 12; i++) {
    await world.createTask(contact, {
      text: `${world.token}t${String(i).padStart(2, "0")}`,
      type: "none",
      due_date: after(WEDNESDAY, -DAY - i * MINUTE),
      sales_id: user.salesId,
    });
  }

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openOwnTasks(page, isMobile);

  const rows = page.getByText(new RegExp(`${world.token}t\\d\\d`));
  const firstPage = isMobile ? 10 : 5;
  await expect(rows).toHaveCount(firstPage);

  // Only sections that have tasks are shown.
  expect(await visibleSections(page)).toEqual(["Overdue"]);

  await page.getByRole("link", { name: "Load more" }).click();
  await expect(rows).toHaveCount(Math.min(12, firstPage + 10));
  if (!isMobile) {
    // 5 + 10 = 15 >= 12: the link is gone once nothing is hidden.
    await expect(page.getByRole("link", { name: "Load more" })).toHaveCount(0);
  }
});

test("R-TASKS-20 the tasks page exists on mobile only", async ({
  page,
  world,
  isMobile,
}) => {
  const user = await world.createUser("route");
  const contact = await world.createContact(user.salesId, "Route", "Contact");
  await world.createTask(contact, {
    text: `${world.token} routed`,
    type: "none",
    due_date: after(WEDNESDAY, DAY),
    sales_id: user.salesId,
  });

  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await page.goto("/#/tasks");

  const tasksTitle = page.getByRole("heading", { name: "Tasks", level: 1 });
  if (isMobile) {
    await expect(tasksTitle).toBeVisible();
    await expect(page.getByText(`${world.token} routed`)).toBeVisible();
  } else {
    // Desktop has no tasks page: the route renders nothing...
    await expect(page.getByRole("navigation").first()).toBeVisible();
    await expect(tasksTitle).toHaveCount(0);
    await expect(page.getByText(`${world.token} routed`)).toHaveCount(0);
    // ...and the same tasks are on the dashboard instead.
    await adapter.openOwnTasks(page, isMobile);
    await expect(page.getByText("Upcoming Tasks")).toBeVisible();
    await expect(page.getByText(`${world.token} routed`)).toBeVisible();
  }
});
