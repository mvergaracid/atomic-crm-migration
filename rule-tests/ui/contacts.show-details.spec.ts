import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { adapter } from "./adapters";
import { DAY, HOUR, SECTIONS, after, sectionsOf, setClock, WEDNESDAY } from "./support";

// What the contact page shows: avatar (R-CONTACTS-60), recently viewed contacts (65), the mobile
// tabs (66), tasks (67), notes (68), personal info (69, 70) and background info (71).

// A 1x1 PNG: an avatar image that loads without any network access.
const PNG_DATA_URI =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const openContactTab = async (page: Page, id: number, tab: string) => {
  await page.goto(`/#/contacts/${id}/show?tab=${tab}`);
};

const selectedTab = (page: Page) => page.getByRole("tab", { selected: true });

test.describe("desktop contact page", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, "desktop layout only");
  });

  test("R-CONTACTS-60 the avatar shows the image, or the upper case initials of first and last name when the image does not load", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const broken = await world.createContact(user.salesId, "ada", world.token, {
      avatar: { src: "https://avatars.example.invalid/missing.png" },
    });
    const noAvatar = await world.createContact(user.salesId, "bob", world.token);
    const working = await world.createContact(user.salesId, "eve", world.token, {
      avatar: { src: PNG_DATA_URI },
    });
    await adapter.login(page, user);

    const initial = world.token.charAt(0).toUpperCase();
    await adapter.openContact(page, broken);
    await expect(page.getByText(`A${initial}`, { exact: true })).toBeVisible();
    await adapter.openContact(page, noAvatar);
    await expect(page.getByText(`B${initial}`, { exact: true })).toBeVisible();

    await adapter.openContact(page, working);
    await expect(page.locator(`img[src="${PNG_DATA_URI}"]`)).toBeVisible();
    await expect(page.getByText(`E${initial}`, { exact: true })).toHaveCount(0);
  });

  test("R-CONTACTS-60 a contact with no avatar and no first or last name shows no avatar at all", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "", "", { title: "Nameless" });
    await adapter.login(page, user);
    await adapter.openContact(page, id);

    await expect(page.getByText("Nameless", { exact: true })).toBeVisible();
    // No image and no initials (one or two capital letters standing alone) next to the title.
    await expect(page.locator(`img[src="${PNG_DATA_URI}"]`)).toHaveCount(0);
    await expect(page.getByRole("main").getByText(/^[A-Z]{1,2}$/)).toHaveCount(0);
  });

  test("R-CONTACTS-65 the search offers the contacts viewed lately, most recent first, without repeats, at most 5, and only those viewed in the last 24 hours", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const ids: number[] = [];
    for (let i = 1; i <= 7; i++) {
      ids.push(await world.createContact(user.salesId, `Seen${i}`, world.token));
    }
    await adapter.login(page, user);
    // Seven views, then the first one again: it moves to the front instead of repeating.
    for (const id of [...ids, ids[0]]) await adapter.openContact(page, id);

    const recent = async () => {
      await page.getByRole("button", { name: "Search" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByText("Recently viewed")).toBeVisible();
      const names = await dialog.getByRole("option").allInnerTexts();
      await page.keyboard.press("Escape");
      return names.map((n) => n.replace(/^[A-Z]{1,2}\s*/, "").split("\n")[0].trim());
    };
    await expect.poll(recent).toEqual([
      `Seen1 ${world.token}`,
      `Seen7 ${world.token}`,
      `Seen6 ${world.token}`,
      `Seen5 ${world.token}`,
      `Seen4 ${world.token}`,
    ]);

    // Age every stored view by 25 hours: nothing is recent any more. The list page is shown
    // first, so reloading does not record a new view.
    await page.goto("/#/contacts");
    await page.evaluate((age) => {
      for (const key of Object.keys(localStorage)) {
        if (!key.endsWith("contacts.recentlyViewed")) continue;
        const views = JSON.parse(localStorage.getItem(key) ?? "[]");
        localStorage.setItem(
          key,
          JSON.stringify(views.map((v: { viewedAt: number }) => ({ ...v, viewedAt: v.viewedAt - age }))),
        );
      }
    }, 25 * 3_600_000);
    await page.reload();
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("dialog").getByText(/Type at least \d+ characters to search/)).toBeVisible();
    await expect(page.getByRole("dialog").getByText("Recently viewed")).toHaveCount(0);
  });

  test("R-CONTACTS-67 the side panel lists the contact's tasks by ascending due date and offers to add one", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "Tasked", world.token);
    const day = (n: number) => new Date(Date.now() + n * DAY).toISOString();
    await world.createTask(id, { text: `${world.token} third`, due_date: day(30), sales_id: user.salesId });
    await world.createTask(id, { text: `${world.token} first`, due_date: day(2), sales_id: user.salesId });
    await world.createTask(id, { text: `${world.token} second`, due_date: day(10), sales_id: user.salesId });
    await adapter.login(page, user);
    await adapter.openContact(page, id);

    await expect(page.getByText(`${world.token} third`)).toBeVisible();
    const body = await page.locator("body").innerText();
    const at = (text: string) => body.indexOf(`${world.token} ${text}`);
    expect(at("first")).toBeGreaterThan(-1);
    expect(at("first")).toBeLessThan(at("second"));
    expect(at("second")).toBeLessThan(at("third"));
    await expect(page.getByRole("button", { name: "Add task" })).toBeVisible();
  });

  test("R-CONTACTS-68 a contact without notes shows the new note form straight away", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "Quiet", world.token);
    await adapter.login(page, user);
    await adapter.openContact(page, id);

    await expect(page.getByRole("textbox", { name: "Add a note" })).toBeVisible();
    await expect(page.getByText("No notes yet")).toHaveCount(0);
  });

  test("R-CONTACTS-68 notes are listed newest first, 25 at a time, loading the next ones when the end is reached", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "Chatty", world.token);
    const label = (n: number) => `${world.token} note ${String(n).padStart(2, "0")}`;
    const rows = Array.from({ length: 27 }, (_, i) => ({
      contact_id: id,
      sales_id: user.salesId,
      text: label(i + 1),
      date: new Date(Date.now() - (i + 1) * HOUR).toISOString(),
    }));
    // Inserted in scrambled order: only the date decides the display order.
    const { error } = await world.admin.from("contact_notes").insert([...rows].reverse());
    expect(error).toBeNull();
    await adapter.login(page, user);
    await adapter.openContact(page, id);

    const notes = page.getByText(new RegExp(`^${world.token} note \\d\\d$`));
    await expect(notes).toHaveCount(25);
    expect(await notes.first().innerText()).toBe(label(1));
    expect(await notes.nth(24).innerText()).toBe(label(25));
    await notes.last().scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 5000);
    await expect(notes).toHaveCount(27);
    expect(await notes.last().innerText()).toBe(label(27));
  });

  test("R-CONTACTS-69 each phone is a tel: link where a trailing extension becomes a pause, with its type shown unless it is Other; email types are not shown", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "Phoned", world.token, {
      email_jsonb: [{ email: `phoned.${world.token}@example.invalid`, type: "Home" }],
      phone_jsonb: [
        { number: "+34 600 123 456 x123", type: "Work" },
        { number: "(555) 010-2000 ext. 45", type: "Home" },
        { number: "555.010.3000", type: "Other" },
      ],
      avatar: { src: PNG_DATA_URI },
    });
    await adapter.login(page, user);
    await adapter.openContact(page, id);

    const phone = (name: string) => page.getByRole("link", { name, exact: true });
    await expect(phone("+34 600 123 456 x123")).toHaveAttribute("href", "tel:+34600123456,123");
    await expect(phone("(555) 010-2000 ext. 45")).toHaveAttribute("href", "tel:5550102000,45");
    await expect(phone("555.010.3000")).toHaveAttribute("href", "tel:5550103000");

    const rowText = (name: string) => phone(name).locator("xpath=..").innerText();
    expect(await rowText("+34 600 123 456 x123")).toContain("Work");
    expect(await rowText("(555) 010-2000 ext. 45")).toContain("Home");
    expect((await rowText("555.010.3000")).trim()).toBe("555.010.3000");
    // The email is listed, its type (Home) only appears next to the phone that has it.
    const email = page.getByRole("link", { name: `phoned.${world.token}@example.invalid` });
    await expect(email).toBeVisible();
    expect((await email.locator("xpath=..").innerText()).trim()).toBe(`phoned.${world.token}@example.invalid`);
  });

  test("R-CONTACTS-70 the newsletter note and the LinkedIn link appear only when set, and each email has a button that copies it", async ({
    page,
    world,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const user = await world.createUser("seller");
    const full = await world.createContact(user.salesId, "Full", world.token, {
      has_newsletter: true,
      linkedin_url: "https://linkedin.example.invalid/in/full",
      email_jsonb: [{ email: `full.${world.token}@example.invalid`, type: "Work" }],
      avatar: { src: PNG_DATA_URI },
    });
    const bare = await world.createContact(user.salesId, "Bare", world.token, {
      has_newsletter: false,
      linkedin_url: null,
    });
    await adapter.login(page, user);

    await adapter.openContact(page, full);
    await expect(page.getByText("Has newsletter")).toBeVisible();
    const linkedin = page.getByRole("link", { name: "LinkedIn" });
    await expect(linkedin).toHaveAttribute("href", "https://linkedin.example.invalid/in/full");
    await expect(linkedin).toHaveAttribute("target", "_blank");
    await page.getByRole("button", { name: "Copy" }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(`full.${world.token}@example.invalid`);

    await adapter.openContact(page, bare);
    await expect(page.getByRole("heading", { name: "Personal info" })).toBeVisible();
    await expect(page.getByText("Has newsletter")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "LinkedIn" })).toHaveCount(0);
  });

  test("R-CONTACTS-71 the background info shows the background, the dates added and of last activity, and who follows the contact", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const other = await world.createUser("other");
    const mine = await world.createContact(user.salesId, "Mine", world.token, {
      background: `Met at a fair ${world.token}`,
      first_seen: "2019-03-04T12:00:00.000Z",
      last_seen: "2024-06-01T12:00:00.000Z",
    });
    const theirs = await world.createContact(other.salesId, "Theirs", world.token);
    await adapter.login(page, user);

    await adapter.openContact(page, mine);
    await expect(page.getByText(`Met at a fair ${world.token}`)).toBeVisible();
    await expect(page.getByText("Added on March 4, 2019")).toBeVisible();
    await expect(page.getByText("Last activity on June 1, 2024")).toBeVisible();
    await expect(page.getByText("Followed by you")).toBeVisible();

    await adapter.openContact(page, theirs);
    await expect(page.getByText(`Followed by ${other.firstName} ${other.lastName}`)).toBeVisible();
    await expect(page.getByText("Followed by you")).toHaveCount(0);
  });
});

test.describe("mobile contact page", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, "mobile layout only");
  });

  test("R-CONTACTS-66 the page has the Notes, Tasks and Details tabs, opens on Notes and honors the tab parameter only when it is one of them", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "Tabbed", world.token);
    await adapter.login(page, user);

    await page.goto(`/#/contacts/${id}/show`);
    await expect(page.getByRole("tab")).toHaveCount(3);
    await expect(selectedTab(page)).toHaveText("Notes");

    await openContactTab(page, id, "details");
    await expect(selectedTab(page)).toHaveText("Details");
    await expect(page.getByRole("heading", { name: "Personal info" })).toBeVisible();

    await openContactTab(page, id, "tasks");
    await expect(selectedTab(page)).toHaveText(/tasks?$/);

    await openContactTab(page, id, "bogus");
    await expect(selectedTab(page)).toHaveText("Notes");
  });

  test("R-CONTACTS-66 the Tasks tab label counts the pending tasks (0 when there are none)", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const busy = await world.createContact(user.salesId, "Busy", world.token);
    const idle = await world.createContact(user.salesId, "Idle", world.token);
    await world.createTask(busy, { text: `${world.token} a`, sales_id: user.salesId });
    await world.createTask(busy, { text: `${world.token} b`, sales_id: user.salesId });
    await world.createTask(busy, {
      text: `${world.token} done`,
      sales_id: user.salesId,
      done_date: new Date().toISOString(),
    });
    await adapter.login(page, user);

    await page.goto(`/#/contacts/${busy}/show`);
    await expect(page.getByRole("tab", { name: "2 tasks" })).toBeVisible();
    await page.goto(`/#/contacts/${idle}/show`);
    await expect(page.getByRole("tab", { name: "0 tasks" })).toBeVisible();
  });

  test("R-CONTACTS-67 the Tasks tab groups the contact's tasks by due date", async ({ page, world }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "Grouped", world.token);
    const texts = {
      overdue: `${world.token} overdue`,
      today: `${world.token} today`,
      later: `${world.token} later`,
    };
    await world.createTask(id, { text: texts.overdue, due_date: after(WEDNESDAY, -2 * DAY), sales_id: user.salesId });
    await world.createTask(id, { text: texts.today, due_date: after(WEDNESDAY, HOUR), sales_id: user.salesId });
    await world.createTask(id, { text: texts.later, due_date: after(WEDNESDAY, 20 * DAY), sales_id: user.salesId });
    await setClock(page, WEDNESDAY);
    await adapter.login(page, user);
    await openContactTab(page, id, "tasks");

    await expect(page.getByText(texts.later)).toBeVisible();
    const sections = await sectionsOf(page, Object.values(texts));
    expect(sections).toEqual({
      [texts.overdue]: SECTIONS[0],
      [texts.today]: SECTIONS[1],
      [texts.later]: SECTIONS[4],
    });
  });

  test("R-CONTACTS-67 without tasks the Tasks tab offers to create the first one", async ({ page, world }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "Free", world.token);
    await adapter.login(page, user);
    await openContactTab(page, id, "tasks");

    await expect(page.getByText("No tasks yet")).toBeVisible();
    await page.getByRole("button", { name: "Add task" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("R-CONTACTS-68 without notes the Notes tab says so and offers a button that opens the note form", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "Quiet", world.token);
    await adapter.login(page, user);
    await page.goto(`/#/contacts/${id}/show`);

    await expect(page.getByText("No notes yet")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Add a note" })).toHaveCount(0);
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});
