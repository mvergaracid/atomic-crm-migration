import { test, expect } from "../support/fixtures";
import type { World } from "../support/world";
import { adapter } from "./adapters";
import { cardLabels, dealPositions } from "./deals-support";
import { DAY, HOUR, MINUTE, WEDNESDAY, after, setClock } from "./support";

// The deal page (the "show" dialog) and the archive flow. Desktop only.

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "the deals pages are not available on mobile");
});

const signedIn = async (world: World, page: import("@playwright/test").Page) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  return user;
};

const base = (world: World, userSalesId: number, label: string, extra: Record<string, unknown> = {}) => ({
  name: `${world.token} ${label}`,
  stage: "opportunity",
  index: 0,
  amount: 100,
  sales_id: userSalesId,
  categories: [],
  contact_ids: [],
  ...extra,
});

// ---- archive and unarchive ----

test("R-DEALS-25 archiving a deal stores the current date in archived_at without changing stage or index, then returns to the board", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const [row] = await world.createDeals([base(world, user.salesId, "to archive", { stage: "won", index: 4 })]);
  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openDeal(page, row.id);

  await page.getByRole("dialog").getByRole("button", { name: "Archive" }).click();

  await expect
    .poll(async () => (await world.getDeal(row.id))?.archived_at, { timeout: 15000 })
    .not.toBeNull();
  const archived = (await world.getDeal(row.id))!;
  expect(Math.abs(new Date(archived.archived_at!).getTime() - WEDNESDAY.getTime())).toBeLessThan(
    5 * MINUTE,
  );
  expect(archived.stage).toBe("won");
  expect(archived.index).toBe(4);
  await expect(page.getByText("Deal archived")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page).toHaveURL(/#\/deals(\?.*)?$/);
});

test("R-DEALS-25 when archiving fails an error is shown and the deal stays open and active", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const [row] = await world.createDeals([base(world, user.salesId, "stubborn")]);
  await page.route("**/rest/v1/deals?*", (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          // The app and the API are different origins: the stubbed answer needs the CORS header too.
          headers: { "access-control-allow-origin": "*" },
          body: '{"message":"boom"}',
        })
      : route.continue(),
  );
  await adapter.openDeal(page, row.id);

  await page.getByRole("dialog").getByRole("button", { name: "Archive" }).click();

  await expect(page.getByText("Error: deal not archived")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect((await world.getDeal(row.id))?.archived_at).toBeNull();
});

test("R-DEALS-27 archived deals are listed apart, newest archive first, grouped by day, and the button only exists when there is one", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await world.createDeals([
    base(world, user.salesId, "live"),
    base(world, user.salesId, "today newer", { archived_at: after(WEDNESDAY, -2 * HOUR) }),
    base(world, user.salesId, "today older", { archived_at: after(WEDNESDAY, -4 * HOUR) }),
    base(world, user.salesId, "yesterday", { archived_at: after(WEDNESDAY, -DAY) }),
    base(world, user.salesId, "three days", { archived_at: after(WEDNESDAY, -3 * DAY) }),
  ]);
  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openBoard(page);

  await page.getByRole("button", { name: "View archived deals" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("today newer")).toBeVisible();

  // The archived list is not filtered by user: deals of other tests or users can add rows and day
  // headers. Only this test's own deals (token prefix) are asserted: the day header each one sits
  // under and their relative order.
  const headings = await dialog.getByRole("heading", { level: 4 }).allInnerTexts();
  for (const expected of ["Today", "Yesterday", "3 days ago"]) {
    expect(headings).toContain(expected);
  }
  const lines = (await dialog.innerText()).split("\n").map((line) => line.trim());
  const own: { label: string; heading: string }[] = [];
  let currentHeading = "";
  for (const line of lines) {
    if (headings.includes(line)) currentHeading = line;
    else if (line.startsWith(`${world.token} `)) {
      own.push({ label: line.slice(world.token.length + 1), heading: currentHeading });
    }
  }
  expect(own).toEqual([
    { label: "today newer", heading: "Today" },
    { label: "today older", heading: "Today" },
    { label: "yesterday", heading: "Yesterday" },
    { label: "three days", heading: "3 days ago" },
  ]);
});

test("R-DEALS-27 without archived deals there is no button to view them", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  await world.createDeals([base(world, user.salesId, "only live")]);
  await adapter.openBoard(page);
  await expect(adapter.dealCard(page, `${world.token} only live`)).toBeVisible();

  await expect(page.getByRole("button", { name: "View archived deals" })).toBeHidden();
});

test("R-DEALS-28 unarchiving puts the deal at index 0 and renumbers the other deals of the stage (archived included) from their position + 1", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const now = new Date().toISOString();
  const rows = await world.createDeals([
    base(world, user.salesId, "a", { index: 0 }),
    base(world, user.salesId, "b", { index: 1 }),
    base(world, user.salesId, "back", { index: 4, archived_at: now }),
    base(world, user.salesId, "z", { index: 7, archived_at: now }),
  ]);
  await adapter.openDeal(page, rows[2].id);

  await page.getByRole("dialog").getByRole("button", { name: "Send back to the board" }).click();

  await expect(page.getByText("Deal unarchived")).toBeVisible();
  await expect
    .poll(async () => (await world.getDeal(rows[2].id))?.archived_at, { timeout: 15000 })
    .toBeNull();
  // Order by index: a(0) b(1) back(4) z(7) -> positions 0..3 -> a=1, b=2, back=0, z=4 (a gap at 3).
  await expect
    .poll(async () => (await dealPositions(world, rows.map((d) => d.id))).z.index, {
      timeout: 15000,
    })
    .toBe(4);
  const positions = await dealPositions(world, rows.map((d) => d.id));
  expect([positions.a.index, positions.b.index, positions.back.index, positions.z.index]).toEqual(
    [1, 2, 0, 4],
  );
});

test("R-DEALS-29 an unarchived deal ends up at the top of its column, although a code comment says it goes last", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const rows = await world.createDeals([
    base(world, user.salesId, "first", { index: 0 }),
    base(world, user.salesId, "second", { index: 1 }),
    base(world, user.salesId, "returning", { index: 2, archived_at: new Date().toISOString() }),
  ]);
  await adapter.openDeal(page, rows[2].id);
  await page.getByRole("dialog").getByRole("button", { name: "Send back to the board" }).click();

  await expect(page.getByText("Deal unarchived")).toBeVisible();
  await expect(adapter.dealCard(page, `${world.token} returning`)).toBeVisible();
  expect(await cardLabels(adapter.boardColumn(page, "Opportunity"), world.token)).toEqual([
    "returning",
    "first",
    "second",
  ]);
});

test("R-DEALS-30 an active deal offers Archive and Edit; an archived one shows a notice and offers Send back and Delete, without Edit", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const rows = await world.createDeals([
    base(world, user.salesId, "active"),
    base(world, user.salesId, "archived", { archived_at: new Date().toISOString() }),
  ]);

  await adapter.openDeal(page, rows[0].id);
  let dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Archive" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Edit" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete" })).toBeHidden();
  await expect(dialog.getByRole("button", { name: "Send back to the board" })).toBeHidden();
  await expect(dialog.getByText("Archived Deal")).toBeHidden();

  await adapter.openDeal(page, rows[1].id);
  dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Archived Deal")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Send back to the board" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Archive", exact: true })).toBeHidden();
  await expect(dialog.getByRole("link", { name: "Edit" })).toBeHidden();
});

// ---- optional values on screen ----

test("R-DEALS-37 a deal without company is shown on the board with only its name", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  await world.createDeals([base(world, user.salesId, "orphan", { company_id: null })]);
  await adapter.openBoard(page);

  const card = adapter.dealCard(page, `${world.token} orphan`);
  await expect(card).toBeVisible();
  const text = await card.innerText();
  expect(text.split("\n")[0]).toBe(`${world.token} orphan`);
});

test("R-DEALS-39 a deal without amount is shown on the board and on its page without an amount", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const [row] = await world.createDeals([base(world, user.salesId, "unpriced", { amount: null })]);
  await adapter.openBoard(page);
  await expect(adapter.dealCard(page, `${world.token} unpriced`)).toBeVisible();
  await expect(adapter.boardColumn(page, "Opportunity")).toContainText("$0.00");

  await adapter.openDeal(page, row.id);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: `${world.token} unpriced` })).toBeVisible();
  await expect(dialog.getByText("Budget")).toBeHidden();
});

// ---- expected closing date ----

test("R-DEALS-42 a closing date before now is marked 'Past'; a later one is not", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const rows = await world.createDeals([
    base(world, user.salesId, "late", { expected_closing_date: "2026-12-01" }),
    base(world, user.salesId, "ahead", { expected_closing_date: "2026-12-03" }),
  ]);
  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);

  await adapter.openDeal(page, rows[0].id);
  await expect(page.getByRole("dialog").getByText("Dec 1, 2026")).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Past", { exact: true })).toBeVisible();

  await adapter.openDeal(page, rows[1].id);
  await expect(page.getByRole("dialog").getByText("Dec 3, 2026")).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Past", { exact: true })).toBeHidden();
});

test("R-DEALS-43 a closing date of today is already 'Past' because it is compared as UTC midnight", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const [row] = await world.createDeals([
    base(world, user.salesId, "today", { expected_closing_date: "2026-12-02" }),
  ]);
  await setClock(page, WEDNESDAY); // 2026-12-02T12:00Z, same day as the closing date
  await adapter.login(page, user);

  await adapter.openDeal(page, row.id);
  await expect(page.getByRole("dialog").getByText("Dec 2, 2026")).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Past", { exact: true })).toBeVisible();
});

test.describe("west of UTC", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("R-DEALS-43 west of UTC the badge appears while it is still the day before locally", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const [row] = await world.createDeals([
      base(world, user.salesId, "tomorrow locally", { expected_closing_date: "2026-12-02" }),
    ]);
    // 2026-12-02T01:00Z is December 1st, 17:00 in Los Angeles: the closing date is "tomorrow" there.
    await setClock(page, new Date("2026-12-02T01:00:00.000Z"));
    await adapter.login(page, user);

    await adapter.openDeal(page, row.id);
    await expect(page.getByRole("dialog").getByText("Dec 2, 2026")).toBeVisible();
    await expect(page.getByRole("dialog").getByText("Past", { exact: true })).toBeVisible();
  });
});

test.describe("east of UTC", () => {
  test.use({ timezoneId: "Pacific/Auckland" });

  test("R-DEALS-43 east of UTC the badge appears only hours after the local midnight", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const [row] = await world.createDeals([
      base(world, user.salesId, "today locally", { expected_closing_date: "2026-12-02" }),
    ]);
    // 2026-12-01T23:00Z is December 2nd, 12:00 in Auckland: already the closing day locally.
    await setClock(page, new Date("2026-12-01T23:00:00.000Z"));
    await adapter.login(page, user);

    await adapter.openDeal(page, row.id);
    await expect(page.getByRole("dialog").getByText("Dec 2, 2026")).toBeVisible();
    await expect(page.getByRole("dialog").getByText("Past", { exact: true })).toBeHidden();
  });
});

test("R-DEALS-44 the page says there is no closing date when it is null", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const [row] = await world.createDeals([base(world, user.salesId, "open ended")]);

  await adapter.openDeal(page, row.id);
  await expect(page.getByRole("dialog").getByText("No closing date")).toBeVisible();
});

test("R-DEALS-44 a stored closing date that is not YYYY-MM-DD is shown as invalid without failing", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const [row] = await world.createDeals([
    base(world, user.salesId, "weird", { expected_closing_date: "2026-12-02" }),
  ]);
  // The column is a date, so a malformed value can only reach the page through the response.
  await page.route(`**/rest/v1/deals?*id=eq.${row.id}*`, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const patch = (record: Record<string, unknown>) => ({
      ...record,
      expected_closing_date: "2026/12/02",
    });
    await route.fulfill({
      response,
      json: Array.isArray(body) ? body.map(patch) : patch(body),
    });
  });

  await adapter.openDeal(page, row.id);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: `${world.token} weird` })).toBeVisible();
  await expect(dialog.getByText("Invalid date")).toBeVisible();
  await expect(dialog.getByText("Past", { exact: true })).toBeHidden();
});

// ---- categories ----

test("R-DEALS-46 a category that is not configured is shown with its raw value", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const [row] = await world.createDeals([
    base(world, user.salesId, "odd", { categories: ["copywriting", "legacy-category"] }),
  ]);

  await adapter.openBoard(page);
  await expect(adapter.dealCard(page, `${world.token} odd`)).toContainText(
    "Copywriting, legacy-category",
  );
  await adapter.openDeal(page, row.id);
  await expect(page.getByRole("dialog").getByText("Copywriting, legacy-category")).toBeVisible();
});

// ---- notes ----

test("R-DEALS-59 the notes of a deal are listed newest first, 25 at a time with progressive loading", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const [row] = await world.createDeals([base(world, user.salesId, "noted")]);
  const start = new Date("2026-06-01T10:00:00.000Z").getTime();
  const notes = Array.from({ length: 30 }, (_, i) => ({
    deal_id: row.id,
    sales_id: user.salesId,
    text: `${world.token} note ${String(i).padStart(2, "0")}`,
    date: new Date(start + i * HOUR).toISOString(),
  }));
  const inserted = await world.admin.from("deal_notes").insert(notes);
  expect(inserted.error).toBeNull();

  await adapter.openDeal(page, row.id);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(`${world.token} note 29`)).toBeVisible();

  // Newest first: note 29 comes before note 28 and the 25 newest (05..29) are loaded.
  const text = await dialog.innerText();
  expect(text.indexOf("note 29")).toBeLessThan(text.indexOf("note 28"));
  await expect(dialog.getByText(`${world.token} note 05`)).toBeVisible();
  await expect(dialog.getByText(`${world.token} note 04`)).toBeHidden();

  // Scrolling to the end loads the next page.
  await dialog.getByText(`${world.token} note 05`).scrollIntoViewIfNeeded();
  await expect(dialog.getByText(`${world.token} note 00`)).toBeAttached({ timeout: 15000 });
});

test("R-DEALS-59 a new note is stored with the deal, the signed-in user and the current date, or the chosen date", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const [row] = await world.createDeals([base(world, user.salesId, "talk")]);
  await setClock(page, WEDNESDAY);
  await adapter.login(page, user);
  await adapter.openDeal(page, row.id);
  const dialog = page.getByRole("dialog");

  await dialog.getByPlaceholder("Add a note").fill(`${world.token} first note`);
  await dialog.getByRole("button", { name: "Add this note" }).click();
  await expect(page.getByText("Note added")).toBeVisible();

  const notes = async () =>
    (
      await world.admin
        .from("deal_notes")
        .select("*")
        .eq("deal_id", row.id)
        .order("id")
    ).data ?? [];
  await expect.poll(async () => (await notes()).length).toBe(1);
  const [first] = await notes();
  expect(first.text).toBe(`${world.token} first note`);
  expect(first.sales_id).toBe(user.salesId);
  expect(Math.abs(new Date(first.date).getTime() - WEDNESDAY.getTime())).toBeLessThan(5 * MINUTE);

  await dialog.getByRole("button", { name: "Show options" }).click();
  await dialog.getByLabel("Date").fill("2026-03-04T09:30");
  await dialog.getByPlaceholder("Add a note").fill(`${world.token} dated note`);
  await dialog.getByRole("button", { name: "Add this note" }).click();
  await expect.poll(async () => (await notes()).length).toBe(2);
  const dated = (await notes())[1];
  expect(dated.deal_id).toBe(row.id);
  expect(new Date(dated.date).toISOString()).toBe("2026-03-04T09:30:00.000Z");
});

test("R-DEALS-60 adding a note to a deal does not change the deal's business fields", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const [row] = await world.createDeals([
    base(world, user.salesId, "steady", {
      stage: "proposal-sent",
      index: 3,
      amount: 4200,
      categories: ["copywriting"],
      description: "keep me",
    }),
  ]);
  const before = (await world.getDeal(row.id))!;
  await adapter.openDeal(page, row.id);
  const dialog = page.getByRole("dialog");

  await dialog.getByPlaceholder("Add a note").fill(`${world.token} observation`);
  await dialog.getByRole("button", { name: "Add this note" }).click();
  await expect(page.getByText("Note added")).toBeVisible();
  await expect
    .poll(async () => (await world.admin.from("deal_notes").select("id").eq("deal_id", row.id)).data?.length)
    .toBe(1);
  await page.waitForTimeout(1500);

  const after = (await world.getDeal(row.id))!;
  for (const field of [
    "name",
    "stage",
    "index",
    "amount",
    "categories",
    "description",
    "company_id",
    "sales_id",
    "archived_at",
    "expected_closing_date",
  ] as const) {
    expect(after[field], field).toEqual(before[field]);
  }
});

test("R-DEALS-64 files attached to a deal note are uploaded to storage and the note keeps the uploaded reference", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const [row] = await world.createDeals([base(world, user.salesId, "with file")]);
  await adapter.openDeal(page, row.id);
  const dialog = page.getByRole("dialog");

  await dialog.getByRole("button", { name: "Show options" }).click();
  await dialog.locator("input[type=file]").setInputFiles({
    name: "proposal.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("rule test attachment"),
  });
  await dialog.getByPlaceholder("Add a note").fill(`${world.token} see attachment`);
  await dialog.getByRole("button", { name: "Add this note" }).click();

  await expect
    .poll(async () => (await world.admin.from("deal_notes").select("attachments").eq("deal_id", row.id)).data?.length)
    .toBe(1);
  const note = (await world.admin.from("deal_notes").select("attachments").eq("deal_id", row.id).single()).data!;
  const [attachment] = note.attachments as { path: string; src: string; title: string }[];
  expect(attachment.title).toBe("proposal.txt");
  expect(attachment.path).toMatch(/^0\.\d+\.txt$/);
  expect(attachment.src).toContain(`/storage/v1/object/public/attachments/${attachment.path}`);
  world.trackStorageFile(attachment.path);

  const stored = await world.admin.storage.from("attachments").download(attachment.path);
  expect(stored.error).toBeNull();
  expect(await stored.data!.text()).toBe("rule test attachment");
});

// ---- company page ----

test("R-DEALS-70 the company page offers the deals tab only when the company has deals", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const companyId = await world.createCompany(`${world.token} Tabbed`, user.salesId);
  await page.goto(`/#/companies/${companyId}/show`);
  await expect(page.getByRole("tab", { name: /contact/i }).first()).toBeVisible();
  await expect(page.getByRole("tab", { name: /deal/i })).toBeHidden();

  await world.createDeals([base(world, user.salesId, "tab one", { company_id: companyId })]);
  await page.reload();
  await expect(page.getByRole("tab", { name: "1 deal" })).toBeVisible();
});
