import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { test, expect } from "../support/fixtures";
import type { World } from "../support/world";
import { adapter } from "./adapters";
import { waitForCard } from "./deals-support";

// The deal list screen: filters, search, export and the empty state. Desktop only.

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "the deals pages are not available on mobile");
});

const letters = (prefix = "zq") =>
  prefix +
  Array.from(randomBytes(8))
    .map((b) => String.fromCharCode(97 + (b % 26)))
    .join("");

const base = (world: World, salesId: number, label: string, extra: Record<string, unknown> = {}) => ({
  name: `${world.token} ${label}`,
  stage: "opportunity",
  index: 0,
  amount: 100,
  sales_id: salesId,
  categories: [],
  contact_ids: [],
  ...extra,
});

const search = async (page: import("@playwright/test").Page, text: string) => {
  const box = page.getByRole("textbox", { name: "Search" });
  await box.fill(text);
};

// ---- filters ----

test("R-DEALS-56 a non-administrator can only switch 'only my deals' on and off", async ({
  page,
  world,
}) => {
  const me = await world.createUser("seller");
  const colleague = await world.createUser("colleague");
  await world.createDeals([
    base(world, me.salesId, "mine"),
    base(world, colleague.salesId, "theirs", { index: 1 }),
  ]);
  await adapter.login(page, me);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} theirs`);

  await expect(page.getByRole("combobox", { name: /account manager/i })).toBeHidden();
  await page.getByRole("switch", { name: "Only deals I manage" }).click();
  await expect(adapter.dealCard(page, `${world.token} theirs`)).toBeHidden();
  await expect(adapter.dealCard(page, `${world.token} mine`)).toBeVisible();

  await page.getByRole("switch", { name: "Only deals I manage" }).click();
  await expect(adapter.dealCard(page, `${world.token} theirs`)).toBeVisible();
});

test("R-DEALS-56 an administrator filters by account manager with a selector of salespeople instead", async ({
  page,
  world,
}) => {
  const admin = await world.createUser("boss");
  await world.makeAdmin(admin);
  const colleague = await world.createUser("pat");
  await world.createDeals([
    base(world, admin.salesId, "boss deal"),
    base(world, colleague.salesId, "pat deal", { index: 1 }),
  ]);
  await adapter.login(page, admin);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} pat deal`);

  await expect(page.getByRole("switch", { name: "Only deals I manage" })).toBeHidden();
  await page.getByRole("combobox", { name: "Account manager" }).click();
  await page.keyboard.type("Rtpat");
  await page.getByRole("option", { name: `Rtpat ${world.token}` }).click();

  await expect(adapter.dealCard(page, `${world.token} boss deal`)).toBeHidden();
  await expect(adapter.dealCard(page, `${world.token} pat deal`)).toBeVisible();
});

test("R-DEALS-74 the category filter lists the deals that have any of the selected categories", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await world.createDeals([
    base(world, user.salesId, "web only", { categories: ["website-design"], index: 0 }),
    base(world, user.salesId, "copy only", { categories: ["copywriting"], index: 1 }),
    base(world, user.salesId, "both", { categories: ["website-design", "copywriting"], index: 2 }),
    base(world, user.salesId, "neither", { categories: ["other"], index: 3 }),
  ]);
  await adapter.login(page, user);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} neither`);

  await page.getByRole("button", { name: "Add filter" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Categories" }).click();
  const picker = page.getByRole("main").getByRole("combobox");
  await picker.click();
  await page.getByRole("option", { name: "Website design" }).click();
  await expect(adapter.dealCard(page, `${world.token} neither`)).toBeHidden();
  await expect(adapter.dealCard(page, `${world.token} copy only`)).toBeHidden();

  await picker.click();
  await page.getByRole("option", { name: "Copywriting" }).click();

  // Overlap, not containment: a deal with just one of the two categories is listed.
  await expect(adapter.dealCard(page, `${world.token} web only`)).toBeVisible();
  await expect(adapter.dealCard(page, `${world.token} copy only`)).toBeVisible();
  await expect(adapter.dealCard(page, `${world.token} both`)).toBeVisible();
  await expect(adapter.dealCard(page, `${world.token} neither`)).toBeHidden();
});

test("R-DEALS-75 the text search matches name and description, and also categories by value or label, ignoring case", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const word = letters();
  await world.createDeals([
    base(world, user.salesId, `${word} in name`, { index: 0 }),
    base(world, user.salesId, "in description", { description: `about ${word} here`, index: 1 }),
    base(world, user.salesId, "web", { categories: ["website-design"], index: 2 }),
    base(world, user.salesId, "ui", { categories: ["ui-design"], index: 3 }),
    base(world, user.salesId, "print", { categories: ["print-project"], index: 4 }),
    base(world, user.salesId, "plain", { categories: ["other"], index: 5 }),
  ]);
  await adapter.login(page, user);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} plain`);

  await search(page, word.toUpperCase());
  await expect(adapter.dealCard(page, `${world.token} ${word} in name`)).toBeVisible();
  await expect(adapter.dealCard(page, `${world.token} in description`)).toBeVisible();
  await expect(adapter.dealCard(page, `${world.token} plain`)).toBeHidden();
  await expect(adapter.dealCard(page, `${world.token} web`)).toBeHidden();

  // "website" is not in any name: it matches the configured label of website-design.
  await search(page, "WEBSITE");
  await expect(adapter.dealCard(page, `${world.token} web`)).toBeVisible();
  await expect(adapter.dealCard(page, `${world.token} ui`)).toBeHidden();
  await expect(adapter.dealCard(page, `${world.token} plain`)).toBeHidden();

  // "design" is part of two category labels ("UI Design", "Website design").
  await search(page, "design");
  await expect(adapter.dealCard(page, `${world.token} web`)).toBeVisible();
  await expect(adapter.dealCard(page, `${world.token} ui`)).toBeVisible();
  await expect(adapter.dealCard(page, `${world.token} print`)).toBeHidden();

  // A raw value matches too ("print-project" contains "print-").
  await search(page, "print-proj");
  await expect(adapter.dealCard(page, `${world.token} print`)).toBeVisible();
  await expect(adapter.dealCard(page, `${world.token} web`)).toBeHidden();
});

// ---- export ----

test("R-DEALS-84 the export is the framework's default CSV of the listed deals: raw columns, archived deals excluded", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const companyId = await world.createCompany(`${world.token} Acme`, user.salesId);
  const colleague = await world.createUser("colleague");
  await world.createDeals([
    base(world, user.salesId, "listed", { company_id: companyId, index: 0, amount: 777 }),
    base(world, colleague.salesId, "filtered out", { index: 1 }),
    base(world, user.salesId, "archived", { index: 2, archived_at: new Date().toISOString() }),
  ]);
  await adapter.login(page, user);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} filtered out`);
  await page.getByRole("switch", { name: "Only deals I manage" }).click();
  await expect(adapter.dealCard(page, `${world.token} filtered out`)).toBeHidden();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export" }).click(),
  ]);
  const csv = readFileSync(await download.path(), "utf8");
  const [header, ...rows] = csv.trim().split("\n");
  const columns = header.split(",");

  // Stored fields as they are: identifiers, not the company name or the salesperson's name.
  expect(columns).toEqual(expect.arrayContaining(["id", "name", "company_id", "stage", "amount", "sales_id"]));
  expect(columns).not.toContain("company");
  expect(columns).not.toContain("company_name");
  const text = rows.join("\n");
  expect(text).toContain(`${world.token} listed`);
  expect(text).toContain(String(companyId));
  expect(text).not.toContain(`${world.token} Acme`);
  expect(text).not.toContain("filtered out");
  expect(text).not.toContain("archived");
});

// ---- empty state ----

test("R-DEALS-86 with no deals and no filters the board is replaced by an empty state that offers to create or import deals when contacts exist", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await world.createContact(user.salesId, "Ada", world.token);
  await adapter.login(page, user);
  await adapter.openBoard(page);

  await expect(page.getByRole("heading", { name: "No deals found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create deal" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import CSV" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Opportunity", level: 3 })).toBeHidden();
});

test("R-DEALS-86 without contacts the empty state only invites to create the first contact", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  // The shared database may hold contacts of other users: the list of contacts is answered empty.
  await page.route(/\/rest\/v1\/contacts(_summary)?\?/, (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: {
            "content-range": "*/0",
            // The app and the API are different origins: the stubbed answer needs the CORS headers too.
            "access-control-allow-origin": "*",
            "access-control-expose-headers": "content-range",
          },
          body: "[]",
        })
      : route.continue(),
  );
  await adapter.openBoard(page);

  await expect(page.getByRole("heading", { name: "No deals found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Add your first contact" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create deal" })).toBeHidden();
});

test("R-DEALS-86 the empty state keeps the list of archived deals reachable", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await world.createContact(user.salesId, "Ada", world.token);
  await world.createDeals([
    base(world, user.salesId, "only archived", { archived_at: new Date().toISOString() }),
  ]);
  await adapter.login(page, user);
  await adapter.openBoard(page);

  await expect(page.getByRole("heading", { name: "No deals found" })).toBeVisible();
  await page.getByRole("button", { name: "View archived deals" }).click();
  await expect(page.getByRole("dialog").getByText(`${world.token} only archived`)).toBeVisible();
});
