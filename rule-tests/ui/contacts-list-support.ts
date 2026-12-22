import type { Locator, Page } from "@playwright/test";
import { expect } from "../support/fixtures";
import type { World } from "../support/world";

/** The name search box of the desktop contact list. */
export const searchBox = (page: Page) =>
  page.getByRole("textbox", { name: "Search name, company..." });

/** Types in the name search box (the list reloads after a short debounce). */
export const searchContacts = async (page: Page, text: string) => {
  await searchBox(page).fill(text);
};

/** The list rows of this test: every contact the test creates has the world token as last name. */
export const rows = (page: Page, world: World): Locator =>
  page.getByRole("link", { name: world.token });

/** First names of the listed rows of this test, in display order. */
export const listedFirstNames = async (page: Page, world: World): Promise<string[]> => {
  const texts = await rows(page, world).allInnerTexts();
  const pattern = new RegExp(`([^\\s]+) ${world.token}`);
  return texts.map((text) => text.match(pattern)?.[1] ?? text);
};

/**
 * Waits until the listed first names (rows of this test only) equal the expected ones,
 * ignoring order unless `ordered` is set. Polls, so it also waits for the list to reload.
 */
export const expectListed = async (
  page: Page,
  world: World,
  expected: string[],
  ordered = false,
) => {
  await expect
    .poll(
      async () => {
        const names = await listedFirstNames(page, world);
        return ordered ? names : [...names].sort();
      },
      { timeout: 15_000 },
    )
    .toEqual(ordered ? expected : [...expected].sort());
};

/** The selection checkbox that sits just before the row link of a contact. */
export const rowCheckbox = (page: Page, world: World, firstName: string): Locator =>
  page
    .getByRole("link", { name: `${firstName} ${world.token}` })
    .locator("xpath=preceding::*[@role='checkbox'][1]");

/** The decoded "filter" parameter of the current list URL. */
export const urlFilter = (page: Page): Record<string, unknown> => {
  const hash = new URL(page.url()).hash;
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  const raw = new URLSearchParams(query).get("filter");
  return raw ? JSON.parse(raw) : {};
};
