import { expect, type Locator, type Page } from "@playwright/test";
import type { World } from "../support/world";
import { adapter } from "./adapters";

/** Labels of the cards of a column, in reading order, without the world token and the amount. */
export const cardLabels = async (column: Locator, token: string): Promise<string[]> => {
  const texts = await column.getByRole("button").allInnerTexts();
  return texts.map((text) => text.split("\n")[0].replace(`${token} `, "").trim());
};

/** Index and stage of the given deals, keyed by their label (the part of the name after the token). */
export const dealPositions = async (world: World, ids: number[]) => {
  const { data, error } = await world.admin
    .from("deals")
    .select("id,name,stage,index,archived_at")
    .in("id", ids);
  if (error) throw new Error(error.message);
  const byLabel: Record<string, { stage: string; index: number | null; id: number }> = {};
  for (const row of data ?? []) {
    byLabel[(row.name as string).replace(`${world.token} `, "")] = {
      stage: row.stage,
      index: row.index,
      id: row.id,
    };
  }
  return byLabel;
};

/** Waits until the board shows a card, so the list has loaded before the test acts. */
export const waitForCard = async (page: Page, text: string) => {
  await expect(adapter.dealCard(page, text).first()).toBeVisible();
};
