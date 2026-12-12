import { test, expect } from "../support/fixtures";
import type { World } from "../support/world";
import { adapter } from "./adapters";
import { dealPositions, waitForCard } from "./deals-support";

// The deal form (create and edit): which fields are required, their defaults and what
// is stored when it is saved. The deals pages exist on desktop only.

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "the deals pages are not available on mobile");
});

const setup = async (world: World, page: import("@playwright/test").Page) => {
  const user = await world.createUser("seller");
  await world.createCompany(`${world.token} Acme`, user.salesId);
  await adapter.login(page, user);
  return user;
};

const company = (world: World) => `${world.token} Acme`;

test("R-DEALS-01 the stage is required and can only be chosen among the configured stages", async ({
  page,
  world,
}) => {
  await setup(world, page);
  await adapter.openNewDealForm(page);
  const dialog = page.getByRole("dialog").first();

  await dialog.getByRole("combobox", { name: "Stage" }).click();
  const options = await page.getByRole("option").allInnerTexts();
  expect(options.map((o) => o.trim())).toEqual([
    "Opportunity",
    "Proposal Sent",
    "In Negotiation",
    "Won",
    "Lost",
    "Delayed",
  ]);
  await page.keyboard.press("Escape");

  await adapter.fillDealForm(page, { name: `${world.token} no stage`, company: company(world) });
  await dialog.getByRole("button", { name: "Clear value" }).click();
  await adapter.saveDealForm(page);

  // The form refuses to save: it stays open and nothing is stored.
  await page.waitForTimeout(1500);
  await expect(dialog).toBeVisible();
  expect(await world.myDeals()).toEqual([]);

  // Choosing a stage is what unblocks it.
  await adapter.fillDealForm(page, { stage: "Proposal Sent" });
  await adapter.saveDealForm(page);
  await expect.poll(async () => (await world.myDeals()).length).toBe(1);
  expect((await world.myDeals())[0].stage).toBe("proposal-sent");
});

test("R-DEALS-02 a new deal proposes the stage 'opportunity' even when the configured stages do not include it", async ({
  page,
  world,
}) => {
  await world.setConfiguration({
    dealStages: [
      { value: "alpha", label: "Alpha" },
      { value: "beta", label: "Beta" },
    ],
  });
  await setup(world, page);
  await adapter.openNewDealForm(page);

  await adapter.fillDealForm(page, { name: `${world.token} custom`, company: company(world) });
  await adapter.saveDealForm(page);

  await expect.poll(async () => (await world.myDeals()).length).toBe(1);
  const [created] = await world.myDeals();
  expect(created.stage).toBe("opportunity");
});

test("R-DEALS-35 the deal name is required in the form", async ({ page, world }) => {
  await setup(world, page);
  await adapter.openNewDealForm(page);
  const dialog = page.getByRole("dialog").first();

  await adapter.fillDealForm(page, { company: company(world) });
  await adapter.saveDealForm(page);

  await expect(dialog.getByText("Required")).toBeVisible();
  expect(await world.myDeals()).toEqual([]);
});

test("R-DEALS-36 the company is required in the form", async ({ page, world }) => {
  await setup(world, page);
  await adapter.openNewDealForm(page);
  const dialog = page.getByRole("dialog").first();

  await adapter.fillDealForm(page, { name: `${world.token} no company` });
  await adapter.saveDealForm(page);

  await expect(dialog.getByText("Required")).toBeVisible();
  expect(await world.myDeals()).toEqual([]);
});

test("R-DEALS-38 the amount starts at 0 in the form and a deal is never saved without one", async ({
  page,
  world,
}) => {
  await setup(world, page);
  await adapter.openNewDealForm(page);
  const dialog = page.getByRole("dialog").first();
  const budget = dialog.getByLabel("Budget");

  await expect(budget).toHaveValue("0");
  // The field is marked as required.
  await expect(dialog.getByText("Budget *")).toBeVisible();

  // Emptying the field does not leave the deal without an amount: the default 0 is stored.
  await adapter.fillDealForm(page, { name: `${world.token} budget`, company: company(world) });
  await budget.fill("");
  await adapter.saveDealForm(page);
  await expect.poll(async () => (await world.myDeals()).length).toBe(1);
  expect((await world.myDeals())[0].amount).toBe(0);

  await adapter.openNewDealForm(page);
  await adapter.fillDealForm(page, {
    name: `${world.token} budget 2`,
    company: company(world),
    amount: "1500",
  });
  await adapter.saveDealForm(page);
  await expect.poll(async () => (await world.myDeals()).length).toBe(2);
  expect((await world.myDeals())[1].amount).toBe(1500);
});

test("R-DEALS-40 the expected closing date is optional and must lie between 1900-01-01 and 2900-12-31", async ({
  page,
  world,
}) => {
  await setup(world, page);
  await adapter.openNewDealForm(page);
  const dialog = page.getByRole("dialog").first();

  await adapter.fillDealForm(page, { name: `${world.token} dated`, company: company(world) });

  for (const invalid of ["1899-12-31", "2901-01-01"]) {
    await adapter.fillDealForm(page, { closingDate: invalid });
    await adapter.saveDealForm(page);
    await expect(dialog.getByText("Invalid date")).toBeVisible();
    expect(await world.myDeals()).toEqual([]);
  }

  // The lower bound is accepted.
  await adapter.fillDealForm(page, { closingDate: "1900-01-01" });
  await adapter.saveDealForm(page);
  await expect.poll(async () => (await world.myDeals()).length).toBe(1);
  expect((await world.myDeals())[0].expected_closing_date).toBe("1900-01-01");
});

test("R-DEALS-40 a deal can be saved without an expected closing date and with the upper bound", async ({
  page,
  world,
}) => {
  await setup(world, page);
  await adapter.openNewDealForm(page);
  await adapter.fillDealForm(page, { name: `${world.token} undated`, company: company(world) });
  await adapter.saveDealForm(page);
  await expect.poll(async () => (await world.myDeals()).length).toBe(1);
  expect((await world.myDeals())[0].expected_closing_date).toBeNull();

  await adapter.openNewDealForm(page);
  await adapter.fillDealForm(page, {
    name: `${world.token} last day`,
    company: company(world),
    closingDate: "2900-12-31",
  });
  await adapter.saveDealForm(page);
  await expect.poll(async () => (await world.myDeals()).length).toBe(2);
  expect((await world.myDeals())[1].expected_closing_date).toBe("2900-12-31");
});

test("R-DEALS-45 categories are optional, multiple choice and offered from the configured list", async ({
  page,
  world,
}) => {
  await setup(world, page);
  await adapter.openNewDealForm(page);
  const dialog = page.getByRole("dialog").first();

  await dialog.getByRole("combobox").nth(2).click();
  const options = await page.getByRole("option").allInnerTexts();
  expect(options.map((o) => o.trim())).toEqual([
    "Other",
    "Copywriting",
    "Print project",
    "UI Design",
    "Website design",
  ]);
  await dialog.getByRole("heading", { level: 2 }).click();

  await adapter.fillDealForm(page, {
    name: `${world.token} two categories`,
    company: company(world),
    categories: ["Copywriting", "Website design"],
  });
  await adapter.saveDealForm(page);
  await expect.poll(async () => (await world.myDeals()).length).toBe(1);
  expect((await world.myDeals())[0].categories?.slice().sort()).toEqual([
    "copywriting",
    "website-design",
  ]);
});

test("R-DEALS-45 a deal can be saved without any category", async ({ page, world }) => {
  await setup(world, page);
  await adapter.openNewDealForm(page);
  await adapter.fillDealForm(page, { name: `${world.token} plain`, company: company(world) });
  await adapter.saveDealForm(page);
  await expect.poll(async () => (await world.myDeals()).length).toBe(1);
  expect((await world.myDeals())[0].categories ?? []).toEqual([]);
});

test("R-DEALS-49 the contacts of a deal are optional, default to an empty list and are chosen among the contacts", async ({
  page,
  world,
}) => {
  const user = await setup(world, page);
  await world.createContact(user.salesId, "Ada", world.token);
  const contactId = (await world.admin
    .from("contacts")
    .select("id")
    .like("last_name", `${world.token}%`)
    .single()).data!.id as number;
  await adapter.openNewDealForm(page);
  await adapter.fillDealForm(page, { name: `${world.token} no contacts`, company: company(world) });
  await adapter.saveDealForm(page);
  await expect.poll(async () => (await world.myDeals()).length).toBe(1);
  expect((await world.myDeals())[0].contact_ids).toEqual([]);

  await adapter.openNewDealForm(page);
  await adapter.fillDealForm(page, {
    name: `${world.token} with contact`,
    company: company(world),
    contacts: [`Ada ${world.token}`],
  });
  await adapter.saveDealForm(page);
  await expect.poll(async () => (await world.myDeals()).length).toBe(2);
  expect((await world.myDeals())[1].contact_ids).toEqual([contactId]);
});

test("R-DEALS-53 a deal created from the form is owned by the signed-in user", async ({
  page,
  world,
}) => {
  const user = await setup(world, page);
  await world.createUser("colleague");
  await adapter.openNewDealForm(page);
  await adapter.fillDealForm(page, { name: `${world.token} mine`, company: company(world) });
  await adapter.saveDealForm(page);

  await expect.poll(async () => (await world.myDeals()).length).toBe(1);
  expect((await world.myDeals())[0].sales_id).toBe(user.salesId);
});

test("R-DEALS-08 a new deal is created at index 0 and the deals of the same stage move down one", async ({
  page,
  world,
}) => {
  const user = await setup(world, page);
  const rows = await world.createDeals(
    [
      ["a", "opportunity", 0],
      ["b", "opportunity", 1],
      ["w", "won", 0],
    ].map(([label, stage, index]) => ({
      name: `${world.token} ${label}`,
      stage,
      index,
      amount: 1,
      sales_id: user.salesId,
      categories: [],
      contact_ids: [],
    })),
  );
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} a`);

  await page.getByRole("link", { name: "New Deal" }).click();
  await page.getByRole("dialog").waitFor();
  await adapter.fillDealForm(page, { name: `${world.token} fresh`, company: company(world) });
  await adapter.saveDealForm(page);

  await expect
    .poll(async () => (await dealPositions(world, rows.map((d) => d.id))).b.index, {
      timeout: 15000,
    })
    .toBe(2);
  const positions = await dealPositions(world, rows.map((d) => d.id));
  expect(positions.a.index).toBe(1);
  expect(positions.w.index).toBe(0);
  const [created] = (await world.myDeals()).filter((d) => d.name.endsWith("fresh"));
  expect(created.index).toBe(0);
});

test("R-DEALS-09 a new deal only shifts the deals loaded in the filtered list; hidden deals keep their index", async ({
  page,
  world,
}) => {
  const user = await setup(world, page);
  const colleague = await world.createUser("colleague");
  const rows = await world.createDeals([
    {
      name: `${world.token} mine`,
      stage: "opportunity",
      index: 0,
      amount: 1,
      sales_id: user.salesId,
      categories: [],
      contact_ids: [],
    },
    {
      name: `${world.token} hidden`,
      stage: "opportunity",
      index: 1,
      amount: 1,
      sales_id: colleague.salesId,
      categories: [],
      contact_ids: [],
    },
  ]);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} hidden`);
  await page.getByRole("switch", { name: "Only deals I manage" }).click();
  await expect(adapter.dealCard(page, `${world.token} hidden`)).toBeHidden();

  await page.getByRole("link", { name: "New Deal" }).click();
  await page.getByRole("dialog").waitFor();
  await adapter.fillDealForm(page, { name: `${world.token} fresh`, company: company(world) });
  await adapter.saveDealForm(page);

  await expect
    .poll(async () => (await dealPositions(world, rows.map((d) => d.id))).mine.index, {
      timeout: 15000,
    })
    .toBe(1);
  const positions = await dealPositions(world, rows.map((d) => d.id));
  // The hidden deal was not touched: it now shares index 1 with the shifted one.
  expect(positions.hidden.index).toBe(1);
  const fresh = (await world.myDeals()).find((d) => d.name.endsWith("fresh"));
  expect(fresh?.index).toBe(0);
});

test("R-DEALS-15 changing the stage in the edit form saves only the stage: no index is recalculated", async ({
  page,
  world,
}) => {
  const user = await setup(world, page);
  const companyId = await world.createCompany(`${world.token} Own`, user.salesId);
  const rows = await world.createDeals(
    [
      ["a", "opportunity", 0],
      ["b", "opportunity", 1],
      ["w", "won", 5],
    ].map(([label, stage, index]) => ({
      name: `${world.token} ${label}`,
      stage,
      index,
      amount: 1,
      company_id: companyId,
      sales_id: user.salesId,
      categories: [],
      contact_ids: [],
    })),
  );
  await adapter.openEditDeal(page, rows[0].id);

  await adapter.fillDealForm(page, { stage: "Won" });
  await adapter.saveDealForm(page);

  await expect
    .poll(async () => (await dealPositions(world, rows.map((d) => d.id))).a.stage, {
      timeout: 15000,
    })
    .toBe("won");
  const positions = await dealPositions(world, rows.map((d) => d.id));
  expect(positions.a.index).toBe(0);
  expect(positions.b).toMatchObject({ stage: "opportunity", index: 1 });
  expect(positions.w).toMatchObject({ stage: "won", index: 5 });
});

test("R-DEALS-55 the deal form has no owner field and editing a deal does not reassign it", async ({
  page,
  world,
}) => {
  const user = await setup(world, page);
  const owner = await world.createUser("owner");
  const [row] = await world.createDeals([
    {
      name: `${world.token} theirs`,
      stage: "opportunity",
      index: 0,
      amount: 1,
      sales_id: owner.salesId,
      company_id: null,
      categories: [],
      contact_ids: [],
    },
  ]);
  void user;
  await adapter.openEditDeal(page, row.id);
  const dialog = page.getByRole("dialog").first();

  await expect(dialog.getByLabel("Name")).toBeVisible();
  await expect(dialog.getByText(/account manager|owner|sales/i)).toBeHidden();

  await adapter.fillDealForm(page, { name: `${world.token} theirs edited`, company: company(world) });
  await adapter.saveDealForm(page);

  await expect
    .poll(async () => (await world.getDeal(row.id))?.name, { timeout: 15000 })
    .toBe(`${world.token} theirs edited`);
  expect((await world.getDeal(row.id))?.sales_id).toBe(owner.salesId);
});
