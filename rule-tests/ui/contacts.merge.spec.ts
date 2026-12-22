import type { Page, Request } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import type { World } from "../support/world";
import { adapter } from "./adapters";

// Merging two contacts from the contact page: the dialog (R-CONTACTS-55, 56, 57), where the
// merge buttons are offered (R-CONTACTS-58) and which backend call the UI makes (R-CONTACTS-54).

const MERGE_URL = (url: URL) => url.pathname === "/functions/v1/merge_contacts";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "POST, OPTIONS",
};

const dialog = (page: Page) => page.getByRole("dialog", { name: "Merge Contact" });
const mergeConfirm = (page: Page) => dialog(page).getByRole("button", { name: "Merge Contacts" });

/** Opens the merge dialog of a contact (desktop edit page). */
const openMergeDialog = async (page: Page, id: number) => {
  await adapter.openEditContact(page, id);
  await page.getByRole("button", { name: "Merge with another contact" }).click();
  await expect(dialog(page)).toBeVisible();
};

/** Picks the target contact in the dialog by the text of its option. */
const chooseTarget = async (page: Page, optionText: string | RegExp) => {
  await dialog(page).getByRole("combobox").click();
  await page.getByRole("option", { name: optionText }).click();
};

const contactExists = async (world: World, id: number) =>
  ((await world.admin.from("contacts").select("id").eq("id", id)).data ?? []).length === 1;

test.describe("merge dialog (desktop)", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, "the merge button is only offered on the desktop edit page");
  });

  test("R-CONTACTS-55 the current contact is the one deleted and the preselected target is another contact with exactly the same first and last name", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const loser = await world.createContact(user.salesId, "Dup", world.token, { title: "LoserTitle" });
    const twin = await world.createContact(user.salesId, "Dup", world.token, { title: "TwinTitle" });
    // Same last name but a different first name: not a match.
    await world.createContact(user.salesId, "Dupe", world.token, { title: "NearTitle" });
    await adapter.login(page, user);
    await openMergeDialog(page, loser);

    await expect(dialog(page).getByText("Current Contact (will be deleted)")).toBeVisible();
    await expect(dialog(page).getByText("Target Contact (will be kept)")).toBeVisible();
    // A target is already chosen: the destructive warning (shown only once there is one) is up.
    await expect(dialog(page).getByText("Warning: Destructive Operation")).toBeVisible();
    await expect(mergeConfirm(page)).toBeEnabled();

    // The candidates never include the current contact itself.
    await dialog(page).getByRole("combobox").click();
    const options = (await page.getByRole("option").allInnerTexts()).join("\n");
    expect(options).toContain("TwinTitle");
    expect(options).not.toContain("LoserTitle");
    await page.keyboard.press("Escape");

    // Confirming merges into the twin: the current contact is deleted, the twin is kept.
    await expect(dialog(page)).toBeVisible();
    await mergeConfirm(page).click();
    await expect(page).toHaveURL(new RegExp(`#/contacts/${twin}/show`));
    expect(await contactExists(world, loser)).toBe(false);
    expect(await contactExists(world, twin)).toBe(true);
  });

  test("R-CONTACTS-56 the merge button is disabled until a target is chosen; then the dialog warns that it is destructive and lists what is reassigned", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const loser = await world.createContact(user.salesId, "Loser", world.token, {
      email_jsonb: [
        { email: "one@example.invalid", type: "Work" },
        { email: "two@example.invalid", type: "Home" },
      ],
      phone_jsonb: [{ number: "+34123456789", type: "Work" }],
    });
    await world.createContact(user.salesId, "Winner", world.token, { title: "WinnerTitle" });
    await world.createTask(loser, { text: `${world.token} t1` });
    await world.createTask(loser, { text: `${world.token} t2` });
    await world.admin
      .from("contact_notes")
      .insert({ contact_id: loser, text: `${world.token} n1`, sales_id: user.salesId });
    await world.createDeal("merged deal", { contact_ids: [loser] });
    await adapter.login(page, user);
    await openMergeDialog(page, loser);

    // No contact has the same name: nothing is chosen, so the button is disabled.
    await expect(mergeConfirm(page)).toBeDisabled();
    await expect(dialog(page).getByText("Warning: Destructive Operation")).toHaveCount(0);
    await expect(dialog(page).getByText("What will be merged:")).toHaveCount(0);

    await chooseTarget(page, /WinnerTitle/);
    await expect(mergeConfirm(page)).toBeEnabled();
    await expect(dialog(page).getByText("Warning: Destructive Operation")).toBeVisible();
    await expect(
      dialog(page).getByText("All data will be transferred to the second contact. This action cannot be undone."),
    ).toBeVisible();
    const list = dialog(page).getByRole("listitem");
    await expect(list.filter({ hasText: "1 note will be reassigned" })).toBeVisible();
    await expect(list.filter({ hasText: "2 tasks will be reassigned" })).toBeVisible();
    await expect(list.filter({ hasText: "1 deal will be updated" })).toBeVisible();
    await expect(list.filter({ hasText: "2 email addresses will be added" })).toBeVisible();
    await expect(list.filter({ hasText: "1 phone number will be added" })).toBeVisible();
    await expect(dialog(page).getByText("No additional data to merge")).toHaveCount(0);
  });

  test("R-CONTACTS-56 a contact with nothing to move says there is no additional data", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const loser = await world.createContact(user.salesId, "Bare", world.token);
    await world.createContact(user.salesId, "Target", world.token, { title: "TargetTitle" });
    await adapter.login(page, user);
    await openMergeDialog(page, loser);

    await chooseTarget(page, /TargetTitle/);
    await expect(dialog(page).getByText("No additional data to merge")).toBeVisible();
    await expect(dialog(page).getByText("will be reassigned")).toHaveCount(0);
  });

  test("R-CONTACTS-57 a successful merge shows a success message and opens the winner's page", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const loser = await world.createContact(user.salesId, "Dup", world.token);
    const winner = await world.createContact(user.salesId, "Dup", world.token);
    await world.createTask(loser, { text: `${world.token} moved task` });
    await adapter.login(page, user);
    await openMergeDialog(page, loser);

    await mergeConfirm(page).click();
    await expect(page.getByText("Contacts merged successfully")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#/contacts/${winner}/show`));
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByText(`${world.token} moved task`)).toBeVisible();
    expect(await contactExists(world, loser)).toBe(false);
  });

  test("R-CONTACTS-57 (failure) a failed merge shows an error and keeps the dialog open on the same contact", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const loser = await world.createContact(user.salesId, "Dup", world.token);
    const winner = await world.createContact(user.salesId, "Dup", world.token);
    await adapter.login(page, user);
    await openMergeDialog(page, loser);
    await page.route(
      (url) => MERGE_URL(url),
      (route) =>
        route.request().method() === "OPTIONS"
          ? route.fulfill({ status: 204, headers: CORS })
          : route.fulfill({
              status: 500,
              headers: { ...CORS, "content-type": "application/json" },
              body: JSON.stringify({ message: "Failed to merge contacts: forced" }),
            }),
    );

    await mergeConfirm(page).click();
    await expect(page.getByText("Failed to merge contacts").first()).toBeVisible();
    await expect(dialog(page)).toBeVisible();
    await expect(page).not.toHaveURL(new RegExp(`#/contacts/${winner}/show`));
    expect(await contactExists(world, loser)).toBe(true);
    expect(await contactExists(world, winner)).toBe(true);
  });

  test("R-CONTACTS-54 the UI merges through the merge_contacts edge function (POST with loserId and winnerId) and never calls the SQL function over RPC", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const loser = await world.createContact(user.salesId, "Dup", world.token);
    const winner = await world.createContact(user.salesId, "Dup", world.token);
    await adapter.login(page, user);
    const seen: Request[] = [];
    page.on("request", (r) => {
      const url = new URL(r.url());
      if (MERGE_URL(url) || url.pathname.includes("/rpc/merge_contacts")) seen.push(r);
    });
    await openMergeDialog(page, loser);

    await mergeConfirm(page).click();
    await expect(page).toHaveURL(new RegExp(`#/contacts/${winner}/show`));
    const calls = seen.filter((r) => r.method() !== "OPTIONS");
    expect(calls.map((r) => `${r.method()} ${new URL(r.url()).pathname}`)).toEqual([
      "POST /functions/v1/merge_contacts",
    ]);
    expect(calls[0].postDataJSON()).toEqual({ loserId: loser, winnerId: winner });
  });

  test("R-CONTACTS-58 the edit page offers merge, vCard export and delete; the contact page offers none of them", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "Where", world.token);
    await adapter.login(page, user);

    await adapter.openContact(page, id);
    await expect(page.getByRole("link", { name: "Edit" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Merge with another contact" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Export to vCard" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);

    await adapter.openEditContact(page, id);
    await expect(page.getByRole("button", { name: "Merge with another contact" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Export to vCard" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete" })).toBeVisible();
  });

  test("R-CONTACTS-58 deleting from the edit page is undoable, returns to the list and deletes the contact", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "Doomed", world.token);
    await adapter.login(page, user);
    await adapter.openEditContact(page, id);

    await page.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(page).toHaveURL(/#\/contacts(\?.*)?$/);
    // The deletion reaches the database after the undo window.
    await expect.poll(() => contactExists(world, id), { timeout: 20_000 }).toBe(false);
  });
});

test.describe("contact pages (mobile)", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, "mobile layout only");
  });

  test("R-CONTACTS-58 on mobile the contact page offers neither merge nor vCard, and the edit sheet menu deletes the contact", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const id = await world.createContact(user.salesId, "Phone", world.token);
    await adapter.login(page, user);
    await page.goto(`/#/contacts/${id}/show`);
    await expect(page.getByRole("heading", { name: `Phone ${world.token}`, level: 2 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Merge with another contact" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Export to vCard" })).toHaveCount(0);

    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(page).toHaveURL(/#\/contacts(\?.*)?$/);
    await expect.poll(() => contactExists(world, id), { timeout: 20_000 }).toBe(false);
  });
});
