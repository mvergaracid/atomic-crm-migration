import { test, expect } from "../support/fixtures";
import type { World } from "../support/world";
import { adapter } from "./adapters";

// Importing deals from a CSV file. Desktop only (the deals pages are not on mobile).
// Every imported deal and company carries the world token in its name, which is how
// the cleanup finds them again.

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "the deals pages are not available on mobile");
});

const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
const csv = (header: string[], rows: string[][]) =>
  [header.join(","), ...rows.map((row) => row.map(cell).join(","))].join("\n");

const HEADER = ["name", "company", "categories", "stage", "amount", "expected_closing_date", "description"];
/** One CSV row; only the named columns are filled in. */
const row = (values: Partial<Record<(typeof HEADER)[number], string>>) =>
  HEADER.map((column) => values[column] ?? "");

const signedIn = async (world: World, page: import("@playwright/test").Page) => {
  const user = await world.createUser("importer");
  await adapter.login(page, user);
  return user;
};

const byLabel = (world: World, deals: Awaited<ReturnType<World["myDeals"]>>, label: string) => {
  const found = deals.find((deal) => deal.name === `${world.token} ${label}`);
  if (!found) throw new Error(`deal "${label}" was not imported`);
  return found;
};

test("R-DEALS-76 a row without a name fails alone, unknown columns are ignored and missing ones get their defaults", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const file = csv(
    ["name", "bogus_column"],
    [
      ["", "no name"],
      [`${world.token} only name`, "ignored"],
    ],
  );

  const message = await adapter.importDealsCsv(page, file);

  expect(message).toContain("Imported 1 records, with 1 errors");
  const deals = await world.myDeals();
  expect(deals).toHaveLength(1);
  const [deal] = deals;
  expect(deal.name).toBe(`${world.token} only name`);
  expect(deal.stage).toBe("opportunity");
  expect(deal.contact_ids).toEqual([]);
  expect(deal.sales_id).toBe(user.salesId);
  expect(deal.index).not.toBeNull();
  expect(deal.created_at).toBeTruthy();
  expect(deal.description).toBeNull();
  expect(deal.company_id).toBeNull();
  expect(deal.expected_closing_date).toBeNull();
  expect(deal.amount ?? null).toBeNull();
  expect(deal.categories ?? []).toEqual([]);
});

test("R-DEALS-77 the stage is taken by value or by label ignoring case, and defaults to the first stage", async ({
  page,
  world,
}) => {
  await signedIn(world, page);
  const file = csv(HEADER, [
    row({ name: `${world.token} by value`, stage: "proposal-sent" }),
    row({ name: `${world.token} by label`, stage: "IN NEGOTIATION" }),
    row({ name: `${world.token} unknown`, stage: "no such stage" }),
    row({ name: `${world.token} missing` }),
  ]);

  await adapter.importDealsCsv(page, file);

  const deals = await world.myDeals();
  expect(byLabel(world, deals, "by value").stage).toBe("proposal-sent");
  expect(byLabel(world, deals, "by label").stage).toBe("in-negociation");
  expect(byLabel(world, deals, "unknown").stage).toBe("opportunity");
  expect(byLabel(world, deals, "missing").stage).toBe("opportunity");
});

test("R-DEALS-78 categories are split on commas and semicolons, accepted by value or label, and unknown ones are dropped", async ({
  page,
  world,
}) => {
  await signedIn(world, page);
  const file = csv(HEADER, [
    row({ name: `${world.token} semicolons`, categories: "Website design; UI Design" }),
    row({ name: `${world.token} commas`, categories: "copywriting, NOT A CATEGORY, Other" }),
    row({ name: `${world.token} none`, categories: "nothing known" }),
  ]);

  await adapter.importDealsCsv(page, file);

  const deals = await world.myDeals();
  expect(byLabel(world, deals, "semicolons").categories).toEqual(["website-design", "ui-design"]);
  expect(byLabel(world, deals, "commas").categories).toEqual(["copywriting", "other"]);
  expect(byLabel(world, deals, "none").categories ?? []).toEqual([]);
});

test("R-DEALS-79 companies are matched by trimmed exact name, the lowest id wins and unknown ones are created once", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const acme = `${world.token} Acme`;
  const first = await world.createCompany(acme, user.salesId);
  await world.createCompany(acme, user.salesId);
  const newco = `${world.token} Newco`;
  const file = csv(HEADER, [
    row({ name: `${world.token} d1`, company: `  ${acme}  ` }),
    row({ name: `${world.token} d2`, company: newco }),
    row({ name: `${world.token} d3`, company: newco }),
    row({ name: `${world.token} d4`, company: acme.toUpperCase() }),
  ]);

  await adapter.importDealsCsv(page, file);

  const deals = await world.myDeals();
  expect(byLabel(world, deals, "d1").company_id).toBe(first);
  const created = await world.admin.from("companies").select("id,name").eq("name", newco);
  expect(created.data).toHaveLength(1);
  expect(byLabel(world, deals, "d2").company_id).toBe(created.data![0].id);
  expect(byLabel(world, deals, "d3").company_id).toBe(created.data![0].id);
  // The match is case sensitive: another spelling is a different, new company.
  const upper = await world.admin.from("companies").select("id").eq("name", acme.toUpperCase());
  expect(upper.data).toHaveLength(1);
  expect(byLabel(world, deals, "d4").company_id).toBe(upper.data![0].id);
});

test("R-DEALS-80 the amount is rounded to the nearest integer and an empty or non numeric one is left empty", async ({
  page,
  world,
}) => {
  await signedIn(world, page);
  const file = csv(HEADER, [
    row({ name: `${world.token} up`, amount: "4500.50" }),
    row({ name: `${world.token} down`, amount: "4500.4" }),
    row({ name: `${world.token} text`, amount: "abc" }),
    row({ name: `${world.token} empty`, amount: "" }),
  ]);

  await adapter.importDealsCsv(page, file);

  const deals = await world.myDeals();
  expect(byLabel(world, deals, "up").amount).toBe(4501);
  expect(byLabel(world, deals, "down").amount).toBe(4500);
  expect(byLabel(world, deals, "text").amount ?? null).toBeNull();
  expect(byLabel(world, deals, "empty").amount ?? null).toBeNull();
});

test("R-DEALS-81 the closing date is kept only when it is a real YYYY-MM-DD date in the allowed range, and the deal is created anyway", async ({
  page,
  world,
}) => {
  await signedIn(world, page);
  const file = csv(HEADER, [
    row({ name: `${world.token} valid`, expected_closing_date: "2026-09-30" }),
    row({ name: `${world.token} impossible`, expected_closing_date: "2026-02-31" }),
    row({ name: `${world.token} other format`, expected_closing_date: "09/30/2026" }),
    row({ name: `${world.token} too old`, expected_closing_date: "1899-12-31" }),
    row({ name: `${world.token} too far`, expected_closing_date: "2901-01-01" }),
  ]);

  const message = await adapter.importDealsCsv(page, file);

  expect(message).toContain("Imported 5 records, with 0 errors");
  const deals = await world.myDeals();
  expect(byLabel(world, deals, "valid").expected_closing_date).toBe("2026-09-30");
  for (const label of ["impossible", "other format", "too old", "too far"]) {
    expect(byLabel(world, deals, label).expected_closing_date).toBeNull();
  }
});

test("R-DEALS-82 imported deals are appended at the end of their stage, in CSV order, counting archived deals", async ({
  page,
  world,
}) => {
  const busy = { value: `z${world.token}`, label: `Zeta ${world.token}` };
  const empty = { value: `y${world.token}`, label: `Ypsilon ${world.token}` };
  await world.setConfiguration({
    dealStages: [
      { value: "opportunity", label: "Opportunity" },
      { value: "won", label: "Won" },
      { value: "lost", label: "Lost" },
      busy,
      empty,
    ],
  });
  await world.createDeal("existing", { stage: busy.value, index: 2 });
  await world.createDeal("existing archived", {
    stage: busy.value,
    index: 5,
    archived_at: new Date().toISOString(),
  });
  await signedIn(world, page);
  const file = csv(HEADER, [
    row({ name: `${world.token} busy 1`, stage: busy.label }),
    row({ name: `${world.token} empty 1`, stage: empty.label }),
    row({ name: `${world.token} busy 2`, stage: busy.label }),
    row({ name: `${world.token} empty 2`, stage: empty.label }),
  ]);

  await adapter.importDealsCsv(page, file);

  const deals = await world.myDeals();
  expect(byLabel(world, deals, "busy 1").index).toBe(6);
  expect(byLabel(world, deals, "busy 2").index).toBe(7);
  expect(byLabel(world, deals, "empty 1").index).toBe(0);
  expect(byLabel(world, deals, "empty 2").index).toBe(1);
});

test("R-DEALS-82 parity: when a deal of the stage has a NULL index, numbering still continues after the highest non-null index", async ({ page, world }) => {
  const stage = { value: `x${world.token}`, label: `Xi ${world.token}` };
  await world.setConfiguration({
    dealStages: [
      { value: "opportunity", label: "Opportunity" },
      { value: "won", label: "Won" },
      { value: "lost", label: "Lost" },
      stage,
    ],
  });
  // PARITY: lastIndexOf (useDealImport.ts) takes the first deal sorted by "index DESC" and the
  // Supabase data provider sorts with ".nullslast", so a NULL-index deal never comes first and
  // the highest non-null index (9) wins: imported deals get 10 and 11.
  const noIndex = await world.createDeal("no index", { stage: stage.value, index: null });
  expect((await world.getDeal(noIndex.id))!.index).toBeNull();
  await world.createDeal("high index", { stage: stage.value, index: 9 });
  await signedIn(world, page);
  const file = csv(HEADER, [
    row({ name: `${world.token} first`, stage: stage.label }),
    row({ name: `${world.token} second`, stage: stage.label }),
  ]);

  await adapter.importDealsCsv(page, file);

  const deals = await world.myDeals();
  expect(byLabel(world, deals, "first").index).toBe(10);
  expect(byLabel(world, deals, "second").index).toBe(11);
});

test("R-DEALS-83 imported deals belong to the importing user, have no contacts and share one creation and update time", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const file = csv(HEADER, [
    row({ name: `${world.token} one` }),
    row({ name: `${world.token} two` }),
  ]);
  const before = Date.now();

  await adapter.importDealsCsv(page, file);

  const after = Date.now();
  const deals = await world.myDeals();
  expect(deals).toHaveLength(2);
  for (const deal of deals) {
    expect(deal.sales_id).toBe(user.salesId);
    expect(deal.contact_ids).toEqual([]);
    expect(new Date(deal.created_at).getTime()).toBeGreaterThanOrEqual(before - 60_000);
    expect(new Date(deal.created_at).getTime()).toBeLessThanOrEqual(after + 60_000);
  }
  // Both deals of the batch carry the same instant, and created and updated agree
  expect(deals[0].created_at).toBe(deals[1].created_at);
  expect(deals[0].updated_at).toBe(deals[0].created_at);
});
