import { test, expect } from "../support/fixtures";
import type { World } from "../support/world";
import { adapter } from "./adapters";

// The revenue chart of the dashboard and the (unmounted) pipeline widget. Desktop only.
//
// The chart lists the deals of the shared database that were created in the last six months.
// Test deals are dated in a month far in the future that no real deal uses, and the tests
// look only at the bars of that month.

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "the dashboard chart is not drawn on mobile");
});

const MONTH = "Feb";
const at = (day: number, hour = 12) =>
  new Date(Date.UTC(2040, 1, day, hour)).toISOString();

const session = async (world: World, page: import("@playwright/test").Page) => {
  const user = await world.createUser("seller");
  world.withNote = true;
  // The dashboard shows the chart only when a contact with a note exists.
  await world.createContact(user.salesId, "Chart", world.token);
  await adapter.login(page, user);
  return user;
};

const monthTooltips = async (page: import("@playwright/test").Page, month = MONTH) =>
  (await adapter.chartTooltips(page)).filter((text) => text.startsWith(`${month}:`));

const sorted = (values: string[]) => [...values].sort();

test("R-DEALS-18 the dashboard does not show a deals pipeline widget", async ({ page, world }) => {
  const user = await session(world, page);
  await world.createDeal("pipeline candidate", { stage: "opportunity", sales_id: user.salesId });
  await adapter.openDashboard(page);

  const text = await adapter.dashboardText(page);
  expect(text).not.toMatch(/Deals Pipeline/i);
});

test("R-DEALS-20 won deals add up and lost deals subtract, by the literal stage values won and lost", async ({
  page,
  world,
}) => {
  const user = await session(world, page);
  const deal = (label: string, stage: string, amount: number, day: number) =>
    world.createDeal(label, { stage, amount, sales_id: user.salesId, created_at: at(day) });
  await deal("won a", "won", 700, 10);
  await deal("won b", "won", 300, 11);
  await deal("lost a", "lost", 250, 12);
  await deal("lost b", "lost", 150, 13);
  await adapter.openDashboard(page);

  expect(sorted(await monthTooltips(page))).toEqual(sorted([`${MONTH}: +$1,000.00`, `${MONTH}: -$400.00`]));
});

test("R-DEALS-20 the configured pipeline statuses do not change what counts as won or pending", async ({
  page,
  world,
}) => {
  const user = await session(world, page);
  // "won" is no longer a pipeline status and "opportunity" is one: the chart ignores that.
  await world.setConfiguration({
    dealStages: [
      { value: "opportunity", label: "Opportunity" },
      { value: "proposal-sent", label: "Proposal Sent" },
      { value: "in-negociation", label: "In Negotiation" },
      { value: "won", label: "Won" },
      { value: "lost", label: "Lost" },
      { value: "delayed", label: "Delayed" },
    ],
    dealPipelineStatuses: ["opportunity"],
  });
  await world.createDeal("won deal", { stage: "won", amount: 900, sales_id: user.salesId, created_at: at(10) });
  await world.createDeal("opportunity deal", {
    stage: "opportunity",
    amount: 1000,
    sales_id: user.salesId,
    created_at: at(11),
  });
  await adapter.openDashboard(page);

  expect(sorted(await monthTooltips(page))).toEqual(sorted([`${MONTH}: +$900.00`, `${MONTH}: +$200.00`]));
});

test("R-DEALS-21 pending deals are weighted by stage: 0.2, 0.5, 0.8 and 0.3", async ({ page, world }) => {
  const user = await session(world, page);
  // Amounts differ by orders of magnitude so only the right weights give the expected sum.
  const deal = (stage: string, amount: number, day: number) =>
    world.createDeal(`pending ${stage}`, { stage, amount, sales_id: user.salesId, created_at: at(day) });
  await deal("opportunity", 10000, 10);
  await deal("proposal-sent", 1000, 11);
  await deal("in-negociation", 100, 12);
  await deal("delayed", 10, 13);
  await adapter.openDashboard(page);

  // 10000*0.2 + 1000*0.5 + 100*0.8 + 10*0.3
  expect(await monthTooltips(page)).toEqual([`${MONTH}: +$2,583.00`]);
});

test("R-DEALS-22 a deal in a custom stage, neither won nor lost, breaks the pending amount (not a number)", async ({
  page,
  world,
}) => {
  const user = await session(world, page);
  await world.createDeal("known", { stage: "opportunity", amount: 1000, sales_id: user.salesId, created_at: at(10) });
  await world.createDeal("custom", {
    stage: `custom${world.token}`,
    amount: 777,
    sales_id: user.salesId,
    created_at: at(11),
  });
  await adapter.openDashboard(page);

  const tooltips = await monthTooltips(page);
  // The sum is not numeric, so no finite amount (neither 200, 777 nor 977) is shown for the month.
  expect(tooltips.join("|")).not.toMatch(/\$(200|777|977)\.00/);
  // Control: the dashboard itself did load.
  expect(await adapter.dashboardText(page)).toContain("Latest Activity");
});

test("R-DEALS-23 only the first 100 deals of the last six months, oldest first, are charted", async ({
  page,
  world,
}) => {
  const user = await session(world, page);
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
  const { count } = await world.admin
    .from("deals")
    .select("id", { count: "exact", head: true })
    .gte("created_at", sixMonthsAgo.toISOString());
  const existing = count ?? 0;
  expect(existing, "the shared database already holds 100 recent deals").toBeLessThan(100);

  // The charted slot count left for the test deals is 100 - existing; one more is created and
  // it is the newest one, so it must be the one left out.
  const included = 100 - existing;
  const rows = Array.from({ length: included + 1 }, (_, i) => ({
    name: `${world.token} bulk ${i}`,
    stage: "won",
    index: 0,
    amount: i === included ? 5000000 : 10,
    sales_id: user.salesId,
    categories: [],
    contact_ids: [],
    created_at: new Date(Date.UTC(2040, 1, 10, 0, i)).toISOString(),
  }));
  await world.createDeals(rows);
  await adapter.openDashboard(page);

  const total = (included * 10).toLocaleString("en-US", { style: "currency", currency: "USD" });
  expect(await monthTooltips(page)).toEqual([`${MONTH}: +${total}`]);
});

test("R-DEALS-23 deals created more than six months ago are not charted", async ({ page, world }) => {
  const user = await session(world, page);
  await world.createDeal("recent", { stage: "won", amount: 100, sales_id: user.salesId, created_at: at(10) });
  await world.createDeal("old", {
    stage: "won",
    amount: 999,
    sales_id: user.salesId,
    created_at: new Date(Date.UTC(2020, 2, 10)).toISOString(),
  });
  await adapter.openDashboard(page);

  const tooltips = await adapter.chartTooltips(page);
  expect(tooltips).toContain(`${MONTH}: +$100.00`);
  expect(tooltips.filter((t) => t.startsWith("Mar:"))).toEqual([]);
});

test("R-DEALS-24 archived deals still count in the chart", async ({ page, world }) => {
  const user = await session(world, page);
  await world.createDeal("archived won", {
    stage: "won",
    amount: 400,
    sales_id: user.salesId,
    created_at: at(10),
    archived_at: new Date().toISOString(),
  });
  await world.createDeal("archived lost", {
    stage: "lost",
    amount: 100,
    sales_id: user.salesId,
    created_at: at(11),
    archived_at: new Date().toISOString(),
  });
  await adapter.openDashboard(page);

  expect(sorted(await monthTooltips(page))).toEqual(sorted([`${MONTH}: +$400.00`, `${MONTH}: -$100.00`]));
});
