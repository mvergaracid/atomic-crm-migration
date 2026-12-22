import type { Locator } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { adapter } from "./adapters";
import { rowCheckbox, rows, searchContacts, expectListed } from "./contacts-list-support";

// What a row of the contact list shows (R-CONTACTS-72) and range selection with Shift+click
// (R-CONTACTS-73). Every contact has the world token as last name; the desktop tests narrow the
// list with the name search, the mobile one with the sales_id filter (mobile has no search box).

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const rowOf = (page: import("@playwright/test").Page, world: { token: string }, first: string): Locator =>
  page.getByRole("link", { name: `${first} ${world.token}` });

test.describe("desktop rows", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, "desktop layout only");
  });

  test("R-CONTACTS-72 a row shows avatar initials, name, title at company, pending tasks, tags, last activity and status", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const company = await world.createCompany(`${world.token} Acme`, user.salesId);
    const tag = await world.createTag("vip");
    const full = await world.createContact(user.salesId, "Full", world.token, {
      title: "CEO",
      company_id: company,
      tags: [tag],
      status: "hot",
      last_seen: hoursAgo(1),
    });
    await world.createTask(full, { text: `${world.token} one`, sales_id: user.salesId });
    await world.createTask(full, { text: `${world.token} two`, sales_id: user.salesId });
    await world.createTask(full, {
      text: `${world.token} done`,
      sales_id: user.salesId,
      done_date: new Date().toISOString(),
    });
    await adapter.login(page, user);
    await adapter.openContactList(page);
    await searchContacts(page, world.token);
    await expectListed(page, world, ["Full"]);

    const text = await rowOf(page, world, "Full").innerText();
    expect(text).toContain(`Full ${world.token}`);
    expect(text).toContain(`F${world.token.charAt(0).toUpperCase()}`); // avatar initials
    expect(text).toContain(`CEO at ${world.token} Acme`);
    expect(text).toContain("- 2 tasks"); // pending only: the done task is not counted
    expect(text).toContain(`${world.token} vip`); // the tag
    expect(text).toMatch(/last activity/);
    expect(text).toContain("Hot");
  });

  test("R-CONTACTS-72 the secondary line (and so the tags) only appears with a title, a company or pending tasks; last activity only with last_seen; a single pending task is singular and none is not shown", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const tag = await world.createTag("hidden");
    await world.createContact(user.salesId, "Tagonly", world.token, {
      tags: [tag],
      last_seen: hoursAgo(2),
    });
    await world.createContact(user.salesId, "Titled", world.token, {
      title: "Chief",
      tags: [tag],
      last_seen: null,
    });
    const tasked = await world.createContact(user.salesId, "Tasked", world.token, { last_seen: hoursAgo(3) });
    await world.createTask(tasked, { text: `${world.token} only`, sales_id: user.salesId });
    await adapter.login(page, user);
    await adapter.openContactList(page);
    await searchContacts(page, world.token);
    await expectListed(page, world, ["Tagonly", "Titled", "Tasked"]);

    const tagOnly = await rowOf(page, world, "Tagonly").innerText();
    expect(tagOnly).not.toContain(`${world.token} hidden`); // no title, company or tasks: no tags
    expect(tagOnly).toMatch(/last activity/);

    const titled = await rowOf(page, world, "Titled").innerText();
    expect(titled).toContain("Chief");
    expect(titled).not.toContain("task");
    expect(titled).toContain(`${world.token} hidden`); // a title is enough to show the tags
    expect(titled).not.toMatch(/last activity/); // no last_seen

    const taskedText = await rowOf(page, world, "Tasked").innerText();
    expect(taskedText).toContain("1 task");
    expect(taskedText).not.toContain("1 tasks");
  });

  test("R-CONTACTS-73 Shift+click on a checkbox selects the range since the last box clicked, and again on a selected one unselects the range", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    // Last activity decides the order: C1 is the most recent, so the rows read C1..C4.
    for (let i = 1; i <= 4; i++) {
      await world.createContact(user.salesId, `C${i}`, world.token, { last_seen: hoursAgo(i) });
    }
    await adapter.login(page, user);
    await adapter.openContactList(page);
    await searchContacts(page, world.token);
    await expectListed(page, world, ["C1", "C2", "C3", "C4"], true);
    const box = (name: string) => rowCheckbox(page, world, name);

    await box("C1").click();
    await expect(box("C1")).toBeChecked();
    await box("C3").click({ modifiers: ["Shift"] });
    await expect(box("C1")).toBeChecked();
    await expect(box("C2")).toBeChecked();
    await expect(box("C3")).toBeChecked();
    await expect(box("C4")).not.toBeChecked();

    // C1 is selected: Shift+click on it unselects the range between it and the last one clicked (C3).
    await box("C1").click({ modifiers: ["Shift"] });
    await expect(box("C1")).not.toBeChecked();
    await expect(box("C2")).not.toBeChecked();
    await expect(box("C3")).not.toBeChecked();
    expect(await rows(page, world).count()).toBe(4);
  });
});

test.describe("mobile rows", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, "mobile layout only");
  });

  test("R-CONTACTS-72 a mobile row shows title at company, pending tasks and status, but neither tags nor last activity", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const company = await world.createCompany(`${world.token} Acme`, user.salesId);
    const tag = await world.createTag("vip");
    const full = await world.createContact(user.salesId, "Full", world.token, {
      title: "CEO",
      company_id: company,
      tags: [tag],
      status: "hot",
      last_seen: hoursAgo(1),
    });
    await world.createTask(full, { text: `${world.token} one`, sales_id: user.salesId });
    await world.createTask(full, { text: `${world.token} two`, sales_id: user.salesId });
    // No last activity and no title: the status is still shown.
    await world.createContact(user.salesId, "Plain", world.token, { status: "warm", last_seen: null });
    await adapter.login(page, user);
    await page.goto(`/#/contacts?filter=${encodeURIComponent(JSON.stringify({ sales_id: user.salesId }))}`);
    await expect(rows(page, world)).toHaveCount(2);

    const text = await rowOf(page, world, "Full").innerText();
    expect(text).toContain(`CEO at ${world.token} Acme`);
    expect(text).toContain("2 tasks");
    expect(text).toContain("Hot");
    expect(text).not.toContain(`${world.token} vip`);
    expect(text).not.toMatch(/last activity/);
    const plain = await rowOf(page, world, "Plain").innerText();
    expect(plain).toContain("Warm");
  });
});
