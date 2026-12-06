import type { Page } from "@playwright/test";

/**
 * Fixed instants the browser clock is set to, so time dependent rules do not
 * depend on the weekday the suite runs on. The browser runs in UTC (see config).
 */
export const WEDNESDAY = new Date("2026-12-02T12:00:00.000Z");
export const FRIDAY = new Date("2026-12-04T12:00:00.000Z");
export const SATURDAY = new Date("2026-12-05T12:00:00.000Z");

export const HOUR = 60 * 60 * 1000;
export const MINUTE = 60 * 1000;
export const DAY = 24 * HOUR;

export const after = (base: Date, ms: number) =>
  new Date(base.getTime() + ms).toISOString();

/** Sets the browser clock (it keeps ticking from that instant). Call before the first navigation. */
export const setClock = async (page: Page, at: Date) => {
  await page.clock.install({ time: at });
};

export const SECTIONS = ["Overdue", "Today", "Tomorrow", "This week", "Later"] as const;
export type Section = (typeof SECTIONS)[number];

/**
 * Reads the visible text of the page and reports, for each given task text, the
 * due-date section heading it is listed under (or null when it is not shown).
 * Only visible text is used, so it works for any front end that renders the
 * section titles and the tasks in reading order.
 */
export const sectionsOf = async (
  page: Page,
  texts: string[],
): Promise<Record<string, Section | null>> => {
  const body = await page.locator("body").innerText();
  const lines = body.split("\n").map((l) => l.trim());
  const result: Record<string, Section | null> = {};
  for (const text of texts) result[text] = null;
  let current: Section | null = null;
  for (const line of lines) {
    const heading = SECTIONS.find((s) => s.toLowerCase() === line.toLowerCase());
    if (heading) {
      current = heading;
      continue;
    }
    for (const text of texts) {
      if (line.includes(text) && result[text] === null) result[text] = current;
    }
  }
  return result;
};

/** Section headings currently visible, in order. */
export const visibleSections = async (page: Page): Promise<Section[]> => {
  const body = await page.locator("body").innerText();
  return body
    .split("\n")
    .map((l) => l.trim().toLowerCase())
    .map((l) => SECTIONS.find((s) => s.toLowerCase() === l))
    .filter((s): s is Section => !!s);
};
