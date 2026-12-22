import type { Page, Request } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { adapter } from "./adapters";
import { saveContact } from "./contacts-support";

// The contact page: status selector, adding a note, and which resource the app reads and
// writes. Desktop only in this batch.

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "batch 1 covers the desktop contact page only");
});

/** The status selector of the contact side panel (the note form has its own, named "Status"). */
const asideStatus = (page: Page) =>
  page
    .getByRole("heading", { name: "Status", level: 3 })
    .locator("xpath=following::*[@role='combobox'][1]");

const isContactsWrite = (request: Request) => {
  const url = new URL(request.url());
  return request.method() === "PATCH" && url.pathname === "/rest/v1/contacts";
};

test("R-CONTACTS-12 the status is chosen among the configured statuses plus None (empty string), saves at once and does nothing when unchanged", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const id = await world.createContact(user.salesId, "Status", world.token, { status: "hot" });
  await adapter.login(page, user);
  await adapter.openContact(page, id);
  const select = asideStatus(page);
  await expect(select).toContainText("Hot");

  await select.click();
  const options = (await page.getByRole("option").allInnerTexts()).map((o) => o.trim());
  expect(options).toEqual(["None", "Cold", "Warm", "Hot", "In Contract"]);
  await page.getByRole("option", { name: "Warm" }).click();
  await expect.poll(async () => (await world.getContact(id)).status).toBe("warm");

  // None stores an empty string, not null.
  await select.click();
  await page.getByRole("option", { name: "None" }).click();
  await expect.poll(async () => (await world.getContact(id)).status).toBe("");

  // Choosing the value it already has sends nothing.
  const writes: string[] = [];
  page.on("request", (r) => {
    if (isContactsWrite(r)) writes.push(r.url());
  });
  await select.click();
  await page.getByRole("option", { name: "None" }).click();
  await page.waitForTimeout(1500);
  expect(writes).toEqual([]);
});

test("R-CONTACTS-12 (failure) a failed status change is reported to the user", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const id = await world.createContact(user.salesId, "Failing", world.token, { status: "cold" });
  await adapter.login(page, user);
  await adapter.openContact(page, id);
  await page.route(
    (url) => url.pathname === "/rest/v1/contacts",
    (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({
            status: 400,
            contentType: "application/json",
            body: JSON.stringify({ message: "status-update-refused" }),
          })
        : route.continue(),
  );

  await asideStatus(page).click();
  await page.getByRole("option", { name: "Warm" }).click();
  await expect(page.getByText("status-update-refused")).toBeVisible();
  expect((await world.getContact(id)).status).toBe("cold");
});

test("R-CONTACTS-23 adding a note from the contact page sets last_seen to now, without comparing, and the contact status to the status chosen in the note", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  // last_seen far in the future: a "later only" rule would keep it, this one overwrites it.
  const id = await world.createContact(user.salesId, "Noted", world.token, {
    status: "hot",
    last_seen: "2035-01-01T00:00:00.000Z",
  });
  await adapter.login(page, user);
  await adapter.openContact(page, id);

  await page.getByRole("textbox", { name: "Add a note" }).fill(`${world.token} first note`);
  await page.getByRole("button", { name: "Show options" }).click();
  await page.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: "Warm" }).click();
  // The note itself is dated in the past, so only the client can have set "now".
  await page.getByLabel("Date").fill("2025-01-01T10:00");

  const before = Date.now();
  await page.getByRole("button", { name: "Add this note" }).click();
  await expect.poll(async () => (await world.getContact(id)).status).toBe("warm");
  const contact = await world.getContact(id);
  const lastSeen = new Date(contact.last_seen).getTime();
  expect(lastSeen).toBeGreaterThanOrEqual(before - 5000);
  expect(lastSeen).toBeLessThanOrEqual(Date.now() + 5000);

  const notes = await world.admin.from("contact_notes").select("text,status").eq("contact_id", id);
  expect(notes.data?.map((n) => n.text)).toEqual([`${world.token} first note`]);
});

test("R-CONTACTS-24 the list and the contact page read from contacts_summary, while writes go to the contacts table", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const id = await world.createContact(user.salesId, "Routed", world.token);
  await adapter.login(page, user);

  const reads: string[] = [];
  const writes: Request[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (!url.pathname.startsWith("/rest/v1/contacts")) return;
    if (r.method() === "GET") reads.push(url.pathname);
    else writes.push(r);
  });

  await page.goto("/#/contacts");
  await expect.poll(() => reads.filter((p) => p === "/rest/v1/contacts_summary").length).toBeGreaterThan(0);
  expect(reads).not.toContain("/rest/v1/contacts");

  reads.length = 0;
  await adapter.openContact(page, id);
  expect(reads).toContain("/rest/v1/contacts_summary");
  expect(reads).not.toContain("/rest/v1/contacts");

  await adapter.openEditContact(page, id);
  await page.getByLabel("First name").fill("Renamed");
  const patch = page.waitForRequest(isContactsWrite, { timeout: 20_000 });
  await saveContact(page);
  await patch;
  expect(writes.some((r) => new URL(r.url()).pathname === "/rest/v1/contacts_summary")).toBe(false);
});
