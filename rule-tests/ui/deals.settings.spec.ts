import { test, expect } from "../support/fixtures";
import type { World } from "../support/world";
import { adapter } from "./adapters";

// Deal related settings: pipeline statuses, stages and categories. Administrators, desktop only.

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "the settings page is not part of the mobile app");
});

const DEFAULT_STAGES = [
  { value: "opportunity", label: "Opportunity" },
  { value: "proposal-sent", label: "Proposal Sent" },
  { value: "in-negociation", label: "In Negotiation" },
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
  { value: "delayed", label: "Delayed" },
];
const DEFAULT_CATEGORIES = [
  { value: "other", label: "Other" },
  { value: "copywriting", label: "Copywriting" },
  { value: "print-project", label: "Print project" },
  { value: "ui-design", label: "UI Design" },
  { value: "website-design", label: "Website design" },
];

const adminSession = async (world: World, page: import("@playwright/test").Page) => {
  const user = await world.createUser("admin");
  await world.makeAdmin(user);
  await adapter.login(page, user);
  return user;
};

const savedConfig = async (world: World) => {
  const { data, error } = await world.admin.from("configuration").select("config").eq("id", 1).single();
  if (error) throw new Error(error.message);
  return (data as { config: Record<string, any> }).config;
};

/**
 * Configuration with one extra stage and one extra category that only the test's own
 * deals use, so a removal can be blamed on those deals and not on the shared dev data.
 */
const withOwnItems = (world: World) => ({
  stage: { value: `z${world.token}`, label: `Zeta ${world.token}` },
  category: { value: `c${world.token}`, label: `Cat ${world.token}` },
});

const configWithOwnItems = (world: World) => {
  const { stage, category } = withOwnItems(world);
  return {
    dealStages: [...DEFAULT_STAGES, stage],
    dealCategories: [...DEFAULT_CATEGORIES, category],
  };
};

test("R-DEALS-17 pipeline statuses default to won and the selection chosen in settings is saved", async ({
  page,
  world,
}) => {
  await world.setConfiguration({});
  await adminSession(world, page);
  await adapter.openSettings(page);

  // Save without touching the selector: the stored value is the default
  await adapter.saveSettings(page);
  await expect(page.getByText("Configuration saved successfully")).toBeVisible();
  expect((await savedConfig(world)).dealPipelineStatuses).toEqual(["won"]);

  // Pick one more stage as a pipeline status
  await adapter.togglePipelineStatus(page, "Opportunity");
  await adapter.saveSettings(page);
  await expect
    .poll(async () => (await savedConfig(world)).dealPipelineStatuses, { timeout: 15000 })
    .toEqual(["won", "opportunity"]);
});

test("R-DEALS-47 removing a stage that a deal uses is rejected with the list of blocked values and nothing is saved", async ({
  page,
  world,
}) => {
  const { stage } = withOwnItems(world);
  await world.setConfiguration(configWithOwnItems(world));
  await world.createDeal("uses own stage", { stage: stage.value });
  await adminSession(world, page);
  await adapter.openSettings(page);

  await adapter.removeSettingsItem(page, "stage", DEFAULT_STAGES.length);
  await adapter.saveSettings(page);

  await expect(
    page.getByText(new RegExp(`Cannot remove stages that are still used by deals: .*${stage.value}`)),
  ).toBeVisible();
  await expect(page.getByText("Configuration saved successfully")).toBeHidden();
  expect((await savedConfig(world)).dealStages).toContainEqual(stage);
});

test("R-DEALS-47 removing a category that a deal uses is rejected with the list of blocked values and nothing is saved", async ({
  page,
  world,
}) => {
  const { category } = withOwnItems(world);
  await world.setConfiguration(configWithOwnItems(world));
  await world.createDeal("uses own category", { categories: [category.value] });
  await adminSession(world, page);
  await adapter.openSettings(page);

  await adapter.removeSettingsItem(page, "category", DEFAULT_CATEGORIES.length);
  await adapter.saveSettings(page);

  await expect(
    page.getByText(new RegExp(`Cannot remove categories that are still used by deals: .*${category.value}`)),
  ).toBeVisible();
  await expect(page.getByText("Configuration saved successfully")).toBeHidden();
  expect((await savedConfig(world)).dealCategories).toContainEqual(category);
});

test("R-DEALS-47 removing a stage that no deal uses is accepted", async ({ page, world }) => {
  const { stage } = withOwnItems(world);
  await world.setConfiguration(configWithOwnItems(world));
  await adminSession(world, page);
  await adapter.openSettings(page);

  await adapter.removeSettingsItem(page, "stage", DEFAULT_STAGES.length);
  await adapter.saveSettings(page);

  await expect(page.getByText("Configuration saved successfully")).toBeVisible();
  expect((await savedConfig(world)).dealStages).not.toContainEqual(stage);
});

test("R-DEALS-34 a stage used only by an archived deal cannot be removed", async ({ page, world }) => {
  const { stage } = withOwnItems(world);
  await world.setConfiguration(configWithOwnItems(world));
  await world.createDeal("archived uses own stage", {
    stage: stage.value,
    archived_at: new Date().toISOString(),
  });
  await adminSession(world, page);
  await adapter.openSettings(page);

  await adapter.removeSettingsItem(page, "stage", DEFAULT_STAGES.length);
  await adapter.saveSettings(page);

  await expect(
    page.getByText(new RegExp(`Cannot remove stages that are still used by deals: .*${stage.value}`)),
  ).toBeVisible();
  expect((await savedConfig(world)).dealStages).toContainEqual(stage);
});

test("R-DEALS-34 a category used only by an archived deal cannot be removed", async ({ page, world }) => {
  const { category } = withOwnItems(world);
  await world.setConfiguration(configWithOwnItems(world));
  await world.createDeal("archived uses own category", {
    categories: [category.value],
    archived_at: new Date().toISOString(),
  });
  await adminSession(world, page);
  await adapter.openSettings(page);

  await adapter.removeSettingsItem(page, "category", DEFAULT_CATEGORIES.length);
  await adapter.saveSettings(page);

  await expect(
    page.getByText(new RegExp(`Cannot remove categories that are still used by deals: .*${category.value}`)),
  ).toBeVisible();
  expect((await savedConfig(world)).dealCategories).toContainEqual(category);
});

test("R-DEALS-48 a stage whose value duplicates another one is rejected and nothing is saved", async ({
  page,
  world,
}) => {
  await world.setConfiguration({});
  await adminSession(world, page);
  await adapter.openSettings(page);

  // "Opportunity" gives the same value as the first default stage
  await adapter.addSettingsItem(page, "stage", DEFAULT_STAGES.length, "Opportunity");
  await adapter.saveSettings(page);

  await expect(page.getByText("Duplicate stages: opportunity")).toBeVisible();
  await expect(page.getByText("Configuration saved successfully")).toBeHidden();
  expect((await savedConfig(world)).dealStages ?? DEFAULT_STAGES).toEqual(DEFAULT_STAGES);
});

test("R-DEALS-48 a category whose value duplicates another one is rejected and nothing is saved", async ({
  page,
  world,
}) => {
  await world.setConfiguration({});
  await adminSession(world, page);
  await adapter.openSettings(page);

  await adapter.addSettingsItem(page, "category", DEFAULT_CATEGORIES.length, "UI Design");
  await adapter.saveSettings(page);

  await expect(page.getByText("Duplicate categories: ui-design")).toBeVisible();
  await expect(page.getByText("Configuration saved successfully")).toBeHidden();
  expect((await savedConfig(world)).dealCategories ?? DEFAULT_CATEGORIES).toEqual(DEFAULT_CATEGORIES);
});
