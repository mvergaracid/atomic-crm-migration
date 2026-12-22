import type { Page } from "@playwright/test";
import type { World } from "../support/world";

export type ContactRow = Record<string, any>;

/** Contacts whose last name is (or starts with) the world token: created here or through the UI. */
export const myContacts = async (world: World): Promise<ContactRow[]> => {
  const { data, error } = await world.admin
    .from("contacts")
    .select("*")
    .like("last_name", `${world.token}%`)
    .order("id");
  if (error) throw new Error(error.message);
  return data ?? [];
};

/** Presses the save button of the contact form. */
export const saveContact = async (page: Page) => {
  await page.getByRole("button", { name: "Save" }).click();
};

/** Fills the two required name fields. The last name always carries the world token. */
export const fillNames = async (page: Page, world: World, first = "Ada") => {
  await page.getByLabel("First name").fill(first);
  await page.getByLabel("Last name").fill(world.token);
};
