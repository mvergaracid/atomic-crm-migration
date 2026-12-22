import { test, expect } from "../support/fixtures";
import { adapter } from "./adapters";
import { expectListed, rowCheckbox, searchContacts } from "./contacts-list-support";

// Selecting contacts in the list, bulk tagging, and the tag selector of the contact page.
// Desktop only (the bulk actions and the contact side panel are desktop features).

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "desktop layout only");
});

const dbTags = async (world: Parameters<Parameters<typeof test>[2]>[0]["world"], id: number) =>
  ((await world.getContact(id)).tags as number[]).map(Number).sort((a, b) => a - b);

test("R-CONTACTS-35 selecting contacts offers select all, tag, export and delete; the tag button needs at least one selected contact", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await world.createContact(user.salesId, "One", world.token);
  await world.createContact(user.salesId, "Two", world.token);
  await adapter.login(page, user);
  await adapter.openContactList(page);
  await searchContacts(page, world.token);
  await expectListed(page, world, ["One", "Two"]);

  await expect(page.getByRole("button", { name: "Tag", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Select all" })).toHaveCount(0);

  await rowCheckbox(page, world, "One").check();
  await expect(page.getByText("1 item selected")).toBeVisible();
  await expect(page.getByRole("button", { name: "Select all" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tag", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Export" }).last()).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" })).toBeVisible();

  // With nothing selected the toolbar and the tag button are gone.
  await rowCheckbox(page, world, "One").uncheck();
  await expect(page.getByRole("button", { name: "Tag", exact: true })).toHaveCount(0);

  // Select all selects every contact of the list, not only the visible ones.
  await rowCheckbox(page, world, "Two").check();
  await page.getByRole("button", { name: "Select all" }).click();
  await expect(page.getByText(/\d+ items selected/)).toBeVisible();
  await expect(rowCheckbox(page, world, "One")).toBeChecked();
});

test("R-CONTACTS-36 bulk tagging adds the tag only to the contacts that lack it, removes it from all when all have it, and clears the selection", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const tag = await world.createTag("bulk");
  const withTag = await world.createContact(user.salesId, "Has", world.token, { tags: [tag] });
  const without = await world.createContact(user.salesId, "Lacks", world.token);
  await adapter.login(page, user);
  await adapter.openContactList(page);
  await searchContacts(page, world.token);
  await expectListed(page, world, ["Has", "Lacks"]);

  const tagBoth = async () => {
    await rowCheckbox(page, world, "Has").check();
    await rowCheckbox(page, world, "Lacks").check();
    await page.getByRole("button", { name: "Tag", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: `${world.token} bulk` }).click();
  };

  // Some selected contact lacks the tag: it is added to those only.
  await tagBoth();
  await expect(page.getByText("Tag added to 1 contact")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/item.* selected/)).toHaveCount(0);
  await expect.poll(() => dbTags(world, without), { timeout: 20_000 }).toEqual([tag]);
  expect(await dbTags(world, withTag)).toEqual([tag]);

  // Now all of them have it: it is removed from all.
  await tagBoth();
  await expect(page.getByText("Tag removed from 2 contacts")).toBeVisible();
  await expect.poll(() => dbTags(world, without), { timeout: 20_000 }).toEqual([]);
  await expect.poll(() => dbTags(world, withTag), { timeout: 20_000 }).toEqual([]);
});

test("R-CONTACTS-36 a tag created in the dialog is applied to the whole selection", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const a = await world.createContact(user.salesId, "Aa", world.token);
  const b = await world.createContact(user.salesId, "Bb", world.token);
  await adapter.login(page, user);
  await adapter.openContactList(page);
  await searchContacts(page, world.token);
  await expectListed(page, world, ["Aa", "Bb"]);

  await rowCheckbox(page, world, "Aa").check();
  await rowCheckbox(page, world, "Bb").check();
  await page.getByRole("button", { name: "Tag", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Create new tag" }).click();
  await page.getByLabel("Tag name").fill(`${world.token} fresh`);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Tag added to 2 contacts")).toBeVisible();

  const created = await world.admin.from("tags").select("id").eq("name", `${world.token} fresh`).single();
  expect(created.error).toBeNull();
  const id = created.data!.id as number;
  await expect.poll(() => dbTags(world, a), { timeout: 20_000 }).toEqual([id]);
  await expect.poll(() => dbTags(world, b), { timeout: 20_000 }).toEqual([id]);
});

test("R-CONTACTS-36 (failure) when an update fails an error is shown, the dialog and the selection stay and the updates already made are kept", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const tag = await world.createTag("failing");
  const ok = await world.createContact(user.salesId, "Fine", world.token);
  const bad = await world.createContact(user.salesId, "Broken", world.token);
  await adapter.login(page, user);
  await adapter.openContactList(page);
  await searchContacts(page, world.token);
  await expectListed(page, world, ["Fine", "Broken"]);

  await page.route(
    (url) => url.pathname === "/rest/v1/contacts",
    (route) =>
      route.request().method() === "PATCH" && route.request().url().includes(`id=eq.${bad}`)
        ? route.fulfill({
            status: 400,
            contentType: "application/json",
            body: JSON.stringify({ message: "tag-update-refused" }),
          })
        : route.continue(),
  );
  await rowCheckbox(page, world, "Fine").check();
  await rowCheckbox(page, world, "Broken").check();
  await page.getByRole("button", { name: "Tag", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: `${world.token} failing` }).click();

  await expect(page.getByText("Failed to add tag to contacts")).toBeVisible();
  await expect(page.getByText("2 items selected")).toBeVisible();
  // The update that succeeded is not rolled back; the failed one never reached the database.
  await expect.poll(() => dbTags(world, ok), { timeout: 20_000 }).toEqual([tag]);
  expect(await dbTags(world, bad)).toEqual([]);
});

test("R-CONTACTS-38 the contact page offers only the tags the contact lacks (among the first 10 by name), assigns a new tag and unlinking only detaches it", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const ids: number[] = [];
  for (let i = 1; i <= 11; i++) ids.push(await world.createTag(`t${String(i).padStart(2, "0")}`));
  const contact = await world.createContact(user.salesId, "Tagged", world.token, { tags: [ids[0]] });
  await adapter.login(page, user);
  await adapter.openContact(page, contact);

  await page.getByRole("button", { name: "Add tag" }).click();
  const offered = (await page.getByRole("menuitem").allInnerTexts()).map((t) => t.trim());
  // The contact already has t01 and t11 is beyond the first 10.
  expect(offered).toContain(`${world.token} t02`);
  expect(offered).toContain(`${world.token} t10`);
  expect(offered).not.toContain(`${world.token} t01`);
  expect(offered).not.toContain(`${world.token} t11`);
  expect(offered).toContain("Create new tag");

  await page.getByRole("menuitem", { name: `${world.token} t02` }).click();
  await expect.poll(() => dbTags(world, contact), { timeout: 20_000 }).toEqual([ids[0], ids[1]]);

  // A tag created from here is assigned to the contact.
  await page.getByRole("button", { name: "Add tag" }).click();
  await page.getByRole("menuitem", { name: "Create new tag" }).click();
  await page.getByLabel("Tag name").fill(`${world.token} brand-new`);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  const created = await expect
    .poll(async () => (await world.admin.from("tags").select("id").eq("name", `${world.token} brand-new`)).data?.[0]?.id, { timeout: 20_000 })
    .toBeTruthy()
    .then(async () => (await world.admin.from("tags").select("id").eq("name", `${world.token} brand-new`).single()).data!.id as number);
  await expect.poll(() => dbTags(world, contact), { timeout: 20_000 }).toEqual([ids[0], ids[1], created].sort((a, b) => a - b));

  // Removing a tag from the contact leaves the tag itself alone.
  await page.getByText(`${world.token} t01`, { exact: true }).getByRole("button").click();
  await expect.poll(() => dbTags(world, contact), { timeout: 20_000 }).toEqual([ids[1], created].sort((a, b) => a - b));
  const stillThere = await world.admin.from("tags").select("id").eq("id", ids[0]);
  expect(stillThere.data).toHaveLength(1);
});
