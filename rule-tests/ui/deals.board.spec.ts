import { test, expect } from "../support/fixtures";
import type { World, TestUser } from "../support/world";
import { adapter } from "./adapters";
import { cardLabels, dealPositions, waitForCard } from "./deals-support";

// The Kanban board: what it shows, in which order, and how dragging reorders deals.
// The deals pages exist on desktop only.

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "the deals pages are not available on mobile");
});

const STAGE_LABELS = ["Opportunity", "Proposal Sent", "In Negotiation", "Won", "Lost", "Delayed"];

const signedIn = async (world: World, page: import("@playwright/test").Page) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  return user;
};

const deal = (
  world: World,
  user: TestUser,
  label: string,
  stage: string,
  index: number,
  extra: Record<string, unknown> = {},
) => ({
  name: `${world.token} ${label}`,
  stage,
  index,
  amount: 100,
  sales_id: user.salesId,
  categories: [],
  contact_ids: [],
  ...extra,
});

/** Polls the stored positions until they equal the expected ones. */
const expectPositions = async (
  world: World,
  ids: number[],
  expected: Record<string, { stage: string; index: number }>,
) => {
  await expect
    .poll(
      async () => {
        const found = await dealPositions(world, ids);
        return Object.fromEntries(
          Object.entries(found).map(([label, { stage, index }]) => [label, { stage, index }]),
        );
      },
      { timeout: 15000 },
    )
    .toEqual(expected);
};

test("R-DEALS-04 the default stages, in order, are opportunity, proposal-sent, in-negociation, won, lost and delayed", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const rows = await world.createDeals(
    [
      ["opportunity", "Opportunity"],
      ["proposal-sent", "Proposal Sent"],
      ["in-negociation", "In Negotiation"],
      ["won", "Won"],
      ["lost", "Lost"],
      ["delayed", "Delayed"],
    ].map(([stage], i) => deal(world, user, `s${i}`, stage, 0)),
  );
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} s0`);

  // Each stored value lands in the column with the matching label, in this order.
  for (const [i, label] of STAGE_LABELS.entries()) {
    const column = adapter.boardColumn(page, label);
    await expect(column.getByRole("button", { name: `${world.token} s${i}` })).toBeVisible();
  }
  expect(rows).toHaveLength(6);
});

test("R-DEALS-05 the board has one column per configured stage, in configuration order, and each column lists its deals by ascending index", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  await world.createDeals([
    deal(world, user, "o2", "opportunity", 2),
    deal(world, user, "o0", "opportunity", 0),
    deal(world, user, "o1", "opportunity", 1),
    deal(world, user, "w0", "won", 0),
  ]);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} o0`);

  const headings = await page.getByRole("heading", { level: 3 }).allInnerTexts();
  expect(headings).toEqual(STAGE_LABELS);
  expect(await cardLabels(adapter.boardColumn(page, "Opportunity"), world.token)).toEqual([
    "o0",
    "o1",
    "o2",
  ]);
  expect(await cardLabels(adapter.boardColumn(page, "Won"), world.token)).toEqual(["w0"]);
});

test("R-DEALS-06 a deal whose stage is not configured is shown in the first column and keeps its stored stage", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const [legacy] = await world.createDeals([
    deal(world, user, "legacy", "won-deal", 0),
    deal(world, user, "regular", "opportunity", 1),
  ]);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} legacy`);

  const first = adapter.boardColumn(page, "Opportunity");
  expect(await cardLabels(first, world.token)).toEqual(["legacy", "regular"]);
  expect((await world.getDeal(legacy.id))?.stage).toBe("won-deal");
});

test("R-DEALS-07 the visible order of a column is ascending by index, so index 0 is on top", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  await world.createDeals([
    deal(world, user, "five", "proposal-sent", 5),
    deal(world, user, "zero", "proposal-sent", 0),
    deal(world, user, "three", "proposal-sent", 3),
  ]);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} zero`);

  expect(await cardLabels(adapter.boardColumn(page, "Proposal Sent"), world.token)).toEqual([
    "zero",
    "three",
    "five",
  ]);
});

test("R-DEALS-10 dragging inside a column gives the deal the index of its destination and shifts the deals in between", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const up = await world.createDeals(
    ["a", "b", "c", "d"].map((l, i) => deal(world, user, l, "opportunity", i)),
  );
  const down = await world.createDeals(
    ["e", "f", "g", "h"].map((l, i) => deal(world, user, l, "won", i)),
  );
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} a`);

  // Moving up: c goes where b is; b (between destination and origin) moves down one.
  await adapter.moveCard(page, adapter.dealCard(page, `${world.token} c`), { rows: -1 });
  await expectPositions(world, up.map((d) => d.id), {
    a: { stage: "opportunity", index: 0 },
    b: { stage: "opportunity", index: 2 },
    c: { stage: "opportunity", index: 1 },
    d: { stage: "opportunity", index: 3 },
  });

  // Moving down: f goes where g is; g (between origin and destination) moves up one.
  await adapter.moveCard(page, adapter.dealCard(page, `${world.token} f`), { rows: 1 });
  await expectPositions(world, down.map((d) => d.id), {
    e: { stage: "won", index: 0 },
    f: { stage: "won", index: 2 },
    g: { stage: "won", index: 1 },
    h: { stage: "won", index: 3 },
  });
});

test("R-DEALS-11 dragging to another column changes the stage and takes the destination index, closing the gap in the source column and opening one in the destination", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const rows = await world.createDeals([
    deal(world, user, "a", "opportunity", 0),
    deal(world, user, "b", "opportunity", 1),
    deal(world, user, "c", "opportunity", 2),
    deal(world, user, "x", "proposal-sent", 0),
    deal(world, user, "y", "proposal-sent", 1),
    deal(world, user, "z", "proposal-sent", 2),
  ]);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} a`);

  await adapter.moveCard(page, adapter.dealCard(page, `${world.token} b`), { columns: 1 });

  // Wait for the stage change, then read where the deal landed in the destination column.
  await expect
    .poll(async () => (await dealPositions(world, rows.map((d) => d.id))).b.stage, {
      timeout: 15000,
    })
    .toBe("proposal-sent");
  const after = await dealPositions(world, rows.map((d) => d.id));
  const landed = after.b.index!;
  expect(landed).toBeGreaterThanOrEqual(0);
  expect(landed).toBeLessThanOrEqual(3);

  // Source column: deals after b move up one. Destination: deals at or after the landing index move down one.
  const pushed = (original: number) => (original >= landed ? original + 1 : original);
  expect({
    a: after.a.index,
    c: after.c.index,
    x: after.x.index,
    y: after.y.index,
    z: after.z.index,
  }).toEqual({ a: 0, c: 1, x: pushed(0), y: pushed(1), z: pushed(2) });
});

test("R-DEALS-12 dropping a deal outside every column, or back where it was, changes nothing", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const rows = await world.createDeals(
    ["a", "b", "c"].map((l, i) => deal(world, user, l, "opportunity", i)),
  );
  const initial = {
    a: { stage: "opportunity", index: 0 },
    b: { stage: "opportunity", index: 1 },
    c: { stage: "opportunity", index: 2 },
  };
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} a`);

  await adapter.dragAndCancel(page, adapter.dealCard(page, `${world.token} b`));
  await adapter.dropInPlace(page, adapter.dealCard(page, `${world.token} c`));
  // Give a wrongly issued update time to land before reading.
  await page.waitForTimeout(2000);

  await expectPositions(world, rows.map((d) => d.id), initial);
  expect(await cardLabels(adapter.boardColumn(page, "Opportunity"), world.token)).toEqual([
    "a",
    "b",
    "c",
  ]);
});

test("R-DEALS-13 dropping after the last visible deal of another column, or in an empty one, uses the number of deals of that stage (archived included) plus one", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const now = new Date().toISOString();
  const rows = await world.createDeals([
    deal(world, user, "a", "opportunity", 0),
    // The destination column shows nothing, but holds two archived deals with high indexes.
    deal(world, user, "arch1", "proposal-sent", 3, { archived_at: now }),
    deal(world, user, "arch2", "proposal-sent", 5, { archived_at: now }),
  ]);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} a`);

  await adapter.moveCard(page, adapter.dealCard(page, `${world.token} a`), { columns: 1 });

  // 2 deals in the stage (both archived) + 1 = 3, not "last index + 1" (6). The archived deals
  // with an index of 3 or more are then shifted by one, as for any cross-column drop (R-DEALS-11).
  await expectPositions(world, rows.map((d) => d.id), {
    a: { stage: "proposal-sent", index: 3 },
    arch1: { stage: "proposal-sent", index: 4 },
    arch2: { stage: "proposal-sent", index: 6 },
  });
});

test("R-DEALS-13 dropping at the end of the same column takes the index of the last visible deal", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const now = new Date().toISOString();
  const rows = await world.createDeals([
    deal(world, user, "a", "opportunity", 0),
    deal(world, user, "b", "opportunity", 1),
    deal(world, user, "c", "opportunity", 2),
    deal(world, user, "arch", "opportunity", 9, { archived_at: now }),
  ]);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} a`);

  await adapter.moveCard(page, adapter.dealCard(page, `${world.token} a`), { rows: 2 });

  await expectPositions(world, rows.map((d) => d.id), {
    a: { stage: "opportunity", index: 2 },
    b: { stage: "opportunity", index: 0 },
    c: { stage: "opportunity", index: 1 },
    arch: { stage: "opportunity", index: 9 },
  });
});

test("R-DEALS-14 reordering also updates the deals of the stage that the active filter hides", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const other = await world.createUser("colleague");
  const rows = await world.createDeals([
    deal(world, user, "mine0", "opportunity", 0),
    deal(world, other, "hidden", "opportunity", 1),
    deal(world, user, "mine2", "opportunity", 2),
  ]);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} hidden`);

  // Only the deals I manage are listed: the colleague's deal disappears from the board.
  await page.getByRole("switch", { name: "Only deals I manage" }).click();
  await expect(page.getByRole("button", { name: `${world.token} hidden` })).toBeHidden();

  await adapter.moveCard(page, adapter.dealCard(page, `${world.token} mine0`), { rows: 1 });

  // The hidden deal sits between origin and destination and is shifted anyway.
  await expectPositions(world, rows.map((d) => d.id), {
    mine0: { stage: "opportunity", index: 2 },
    hidden: { stage: "opportunity", index: 0 },
    mine2: { stage: "opportunity", index: 1 },
  });
});

test("R-DEALS-14 a stage holding more than 100 deals is not fully reindexed by a drag", async ({
  page,
  world,
}) => {
  test.setTimeout(120_000);
  const user = await signedIn(world, page);
  // 102 deals with indexes 0..101. The board lists the 100 highest (2..101); the drag only
  // reads the 100 lowest (0..99).
  const rows = await world.createDeals(
    Array.from({ length: 102 }, (_, i) => deal(world, user, `d${i}`, "opportunity", i)),
  );
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} d101`);

  // Drag the first visible deal (index 2) to the very end of the column (index 101).
  await adapter.moveCard(page, adapter.dealCard(page, `${world.token} d2`), { rows: 99 });

  await expect
    .poll(async () => (await dealPositions(world, rows.map((d) => d.id))).d2.index, {
      timeout: 30000,
    })
    .toBe(101);
  const after = await dealPositions(world, rows.map((d) => d.id));
  // Inside the first 100 read: shifted up by one.
  expect(after.d3.index).toBe(2);
  expect(after.d99.index).toBe(98);
  // Beyond the first 100 read: untouched, although a full reindex would have moved them.
  expect(after.d100.index).toBe(100);
  expect(after.d101.index).toBe(101);
});

test("R-DEALS-16 each column shows the sum of the amounts of its visible deals in the configured currency", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const now = new Date().toISOString();
  await world.createDeals([
    deal(world, user, "a", "opportunity", 0, { amount: 1000 }),
    deal(world, user, "b", "opportunity", 1, { amount: 2500 }),
    // Archived deals are not on the board and do not count.
    deal(world, user, "c", "opportunity", 2, { amount: 700000, archived_at: now }),
    deal(world, user, "d", "won", 0, { amount: 120000 }),
  ]);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} a`);

  const opportunity = adapter.boardColumn(page, "Opportunity");
  await expect(opportunity).toContainText("$3.50K");
  await expect(adapter.boardColumn(page, "Won")).toContainText("$120K");
  await expect(adapter.boardColumn(page, "Proposal Sent")).toContainText("$0.00");
});

test("R-DEALS-26 the board lists only deals that are not archived", async ({ page, world }) => {
  const user = await signedIn(world, page);
  await world.createDeals([
    deal(world, user, "live", "opportunity", 0),
    deal(world, user, "gone", "opportunity", 1, { archived_at: new Date().toISOString() }),
  ]);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} live`);

  await expect(page.getByRole("button", { name: `${world.token} gone` })).toBeHidden();
});

test("R-DEALS-85 the board does not paginate: it shows at most 100 non-archived deals", async ({
  page,
  world,
}) => {
  test.setTimeout(120_000);
  const user = await signedIn(world, page);
  const rows = await world.createDeals(
    Array.from({ length: 101 }, (_, i) => deal(world, user, `d${i}`, "opportunity", i)),
  );
  expect(rows).toHaveLength(101);
  await adapter.openBoard(page);
  await waitForCard(page, `${world.token} d100`);

  const column = adapter.boardColumn(page, "Opportunity");
  await expect(column.getByRole("button")).toHaveCount(100);
  // The deal with the lowest index is the one left out.
  await expect(adapter.dealCard(page, `${world.token} d0`)).toBeHidden();
  await expect(page.getByRole("navigation", { name: /pagination/i })).toBeHidden();
});
