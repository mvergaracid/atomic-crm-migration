import { test, expect } from "../support/fixtures";
import { adapter } from "./adapters";
import { fillNames, myContacts, saveContact } from "./contacts-support";

// The contact form (create and edit): required fields, defaults, cleaning of the email and
// phone rows, validations and the pickers. Desktop only in this batch: the mobile layout
// reaches the same form through a side sheet, which is not covered here.

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "batch 1 covers the desktop form only");
});

const emailGroup = (page: import("@playwright/test").Page) =>
  page.getByRole("group", { name: "Email addresses" });
const phoneGroup = (page: import("@playwright/test").Page) =>
  page.getByRole("group", { name: "Phone numbers" });

test("R-CONTACTS-01 first name and last name are required in the contact form", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  await adapter.openNewContactForm(page);

  await saveContact(page);
  await expect(page.getByText("Required")).toHaveCount(2);
  expect(await myContacts(world)).toEqual([]);

  // Only the first name: the last name is still required.
  await page.getByLabel("First name").fill("Ada");
  await saveContact(page);
  await expect(page.getByText("Required")).toHaveCount(1);
  expect(await myContacts(world)).toEqual([]);

  await page.getByLabel("Last name").fill(world.token);
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(1);

  // Edit: emptying the first name blocks the save.
  const [created] = await myContacts(world);
  await adapter.openEditContact(page, created.id);
  await page.getByLabel("First name").fill("");
  await saveContact(page);
  await expect(page.getByText("Required")).toHaveCount(1);
  expect((await myContacts(world))[0].first_name).toBe("Ada");
});

test("R-CONTACTS-02 the account manager is required and chosen among enabled salespeople sorted by last name", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const second = await world.createUser("second");
  const third = await world.createUser("third");
  const off = await world.createUser("off");
  const setNames = async (u: { salesId: number }, first: string, last: string, extra = {}) => {
    const { error } = await world.admin
      .from("sales")
      .update({ first_name: first, last_name: last, ...extra })
      .eq("id", u.salesId);
    if (error) throw new Error(error.message);
  };
  await setNames(second, "Zed", `${world.token}-a`);
  await setNames(third, "Amy", `${world.token}-z`);
  await setNames(off, "Disabled", `${world.token}-b`, { disabled: true });

  await adapter.login(page, user);
  await adapter.openNewContactForm(page);
  const manager = page.getByRole("combobox", { name: "Account manager" });
  await manager.click();
  const options = (await page.getByRole("option").allInnerTexts())
    .map((o) => o.trim())
    .filter((o) => o.includes(world.token));
  // The signed-in user keeps the default last name (the bare token), which sorts first.
  expect(options).toEqual([
    `${user.firstName} ${user.lastName}`,
    `Zed ${world.token}-a`,
    `Amy ${world.token}-z`,
  ]);
  await page.keyboard.press("Escape");

  // The field is marked as required and the form saves with the proposed manager.
  await expect(page.getByText("Account manager *")).toBeVisible();
  await fillNames(page, world);
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(1);
  expect((await myContacts(world))[0].sales_id).toBe(user.salesId);
});

test("R-CONTACTS-03 a new contact starts with the signed-in user as manager, one empty email row, one empty phone row and 'male' selected", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  await adapter.openNewContactForm(page);

  await expect(page.getByRole("combobox", { name: "Account manager" })).toContainText(
    `${user.firstName} ${user.lastName}`,
  );
  await expect(emailGroup(page).getByRole("textbox")).toHaveCount(1);
  await expect(emailGroup(page).getByRole("textbox")).toHaveValue("");
  await expect(emailGroup(page).getByRole("combobox")).toHaveText("Work");
  await expect(phoneGroup(page).getByRole("textbox")).toHaveCount(1);
  await expect(phoneGroup(page).getByRole("textbox")).toHaveValue("");
  await expect(phoneGroup(page).getByRole("combobox")).toHaveText("Work");
  await expect(page.getByRole("radio", { name: "He/Him" })).toBeChecked();

  await fillNames(page, world);
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(1);
  const [created] = await myContacts(world);
  expect(created.sales_id).toBe(user.salesId);
  expect(created.gender).toBe("male");
});

test("R-CONTACTS-04 a contact created from the form gets first_seen and last_seen set to now and an empty tag list", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  await adapter.openNewContactForm(page);
  await fillNames(page, world);

  const before = Date.now();
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(1);
  const after = Date.now();
  const [created] = await myContacts(world);

  for (const field of ["first_seen", "last_seen"]) {
    const at = new Date(created[field]).getTime();
    expect(at).toBeGreaterThanOrEqual(before - 1000);
    expect(at).toBeLessThanOrEqual(after + 1000);
  }
  expect(created.tags).toEqual([]);
});

test("R-CONTACTS-05 empty email and phone rows are dropped on save and an empty list is stored as null", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  await adapter.openNewContactForm(page);
  await fillNames(page, world);
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(1);
  const [empty] = await myContacts(world);
  expect(empty.email_jsonb).toBeNull();
  expect(empty.phone_jsonb).toBeNull();

  // With one email and no phone: only the email list is kept.
  await adapter.openNewContactForm(page);
  await page.getByLabel("First name").fill("Grace");
  await page.getByLabel("Last name").fill(`${world.token}-b`);
  await emailGroup(page).getByRole("textbox").fill("grace@rule-tests.example");
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(2);
  const second = (await myContacts(world))[1];
  expect(second.email_jsonb).toEqual([{ email: "grace@rule-tests.example", type: "Work" }]);
  expect(second.phone_jsonb).toBeNull();

  // On edit, removing the last email row stores null again.
  await adapter.openEditContact(page, second.id);
  await emailGroup(page).getByRole("textbox").fill("");
  await saveContact(page);
  // Edits are undoable: the update reaches the database after the undo delay.
  await expect
    .poll(async () => (await world.getContact(second.id)).email_jsonb, { timeout: 20_000 })
    .toBeNull();
});

test("R-CONTACTS-06 editing a contact without emails or phones shows an empty row for each, and existing values are kept", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const bare = await world.createContact(user.salesId, "Bare", world.token, {
    email_jsonb: null,
    phone_jsonb: null,
  });
  const full = await world.createContact(user.salesId, "Full", `${world.token}-f`, {
    email_jsonb: [
      { email: "one@rule-tests.example", type: "Home" },
      { email: "two@rule-tests.example", type: "Other" },
    ],
    phone_jsonb: [{ number: "555-0101", type: "Work" }],
  });
  await adapter.login(page, user);

  await adapter.openEditContact(page, bare);
  await expect(emailGroup(page).getByRole("textbox")).toHaveCount(1);
  await expect(emailGroup(page).getByRole("textbox")).toHaveValue("");
  await expect(phoneGroup(page).getByRole("textbox")).toHaveCount(1);
  await expect(phoneGroup(page).getByRole("textbox")).toHaveValue("");

  await adapter.openEditContact(page, full);
  await expect(emailGroup(page).getByRole("textbox")).toHaveCount(2);
  await expect(emailGroup(page).getByRole("textbox").nth(0)).toHaveValue("one@rule-tests.example");
  await expect(emailGroup(page).getByRole("textbox").nth(1)).toHaveValue("two@rule-tests.example");
  await expect(emailGroup(page).getByRole("combobox").nth(0)).toHaveText("Home");
  await expect(emailGroup(page).getByRole("combobox").nth(1)).toHaveText("Other");
  await expect(phoneGroup(page).getByRole("textbox")).toHaveValue("555-0101");
});

test("R-CONTACTS-07 emails are validated as emails and phone numbers are not validated", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  await adapter.openNewContactForm(page);
  await fillNames(page, world);
  await emailGroup(page).getByRole("textbox").fill("not-an-email");
  await phoneGroup(page).getByRole("textbox").fill("call me maybe");
  await saveContact(page);

  await expect(page.getByText("Must be a valid email")).toBeVisible();
  expect(await myContacts(world)).toEqual([]);

  await emailGroup(page).getByRole("textbox").fill("valid@rule-tests.example");
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(1);
  const [created] = await myContacts(world);
  expect(created.email_jsonb[0].email).toBe("valid@rule-tests.example");
  expect(created.phone_jsonb).toEqual([{ number: "call me maybe", type: "Work" }]);
});

test("R-CONTACTS-08 the type of an email or phone can only be Work, Home or Other in the form, while the database accepts any type", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  await adapter.openNewContactForm(page);

  for (const group of [emailGroup(page), phoneGroup(page)]) {
    await group.getByRole("combobox").click();
    await page.getByRole("option").first().waitFor();
    const options = (await page.getByRole("option").allInnerTexts()).map((o) => o.trim());
    expect(options).toEqual(["Work", "Home", "Other"]);
    await page.keyboard.press("Escape");
  }

  // The database does not restrict the type (jsonb is free).
  const id = await world.createContact(user.salesId, "Free", `${world.token}-free`, {
    email_jsonb: [{ email: "free@rule-tests.example", type: "Weird" }],
    phone_jsonb: [{ number: "1", type: "Fax" }],
  });
  const stored = await world.getContact(id);
  expect(stored.email_jsonb[0].type).toBe("Weird");
  expect(stored.phone_jsonb[0].type).toBe("Fax");
});

test("R-CONTACTS-09 linkedin_url is optional and must be an http(s) url on linkedin.com", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  await adapter.openNewContactForm(page);
  await fillNames(page, world);
  const linkedin = page.getByLabel("LinkedIn URL");

  await linkedin.fill("https://example.com/in/ada");
  await saveContact(page);
  await expect(page.getByText("URL must be from linkedin.com")).toBeVisible();
  await linkedin.fill("not a url");
  await saveContact(page);
  await expect(page.getByText("Must be a valid URL")).toBeVisible();
  expect(await myContacts(world)).toEqual([]);

  await linkedin.fill("https://www.linkedin.com/in/ada");
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(1);
  expect((await myContacts(world))[0].linkedin_url).toBe("https://www.linkedin.com/in/ada");

  await adapter.openNewContactForm(page);
  // The dot of the pattern is not escaped, but the url must still parse and match: this one is
  // rejected by the host check only if it is not linkedin.com, so it documents what passes.
  await page.getByLabel("First name").fill("Loose");
  await page.getByLabel("Last name").fill(`${world.token}-loose`);
  await page.getByLabel("LinkedIn URL").fill("http://linkedinxcom/in/loose");
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(2);

  // Optional: empty is fine.
  await adapter.openNewContactForm(page);
  await page.getByLabel("First name").fill("None");
  await page.getByLabel("Last name").fill(`${world.token}-none`);
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(3);
});

test("R-CONTACTS-10 leaving the email field fills empty first and last names from the email", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  await adapter.openNewContactForm(page);
  const email = emailGroup(page).getByRole("textbox");

  await email.fill("john.smith@rule-tests.example");
  await email.press("Tab");
  await expect(page.getByLabel("First name")).toHaveValue("John");
  await expect(page.getByLabel("Last name")).toHaveValue("Smith");

  // Without a dot the last name stays empty.
  await page.getByLabel("First name").fill("");
  await page.getByLabel("Last name").fill("");
  await email.fill("cher@rule-tests.example");
  await email.press("Tab");
  await expect(page.getByLabel("First name")).toHaveValue("Cher");
  await expect(page.getByLabel("Last name")).toHaveValue("");

  // If either name already has a value nothing is touched.
  await page.getByLabel("First name").fill("");
  await page.getByLabel("Last name").fill("Kept");
  await email.fill("other.person@rule-tests.example");
  await email.press("Tab");
  await expect(page.getByLabel("First name")).toHaveValue("");
  await expect(page.getByLabel("Last name")).toHaveValue("Kept");
});

test("R-CONTACTS-11 gender is chosen among male, female and nonbinary, labelled He/Him, She/Her and They/Them", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  await adapter.openNewContactForm(page);

  expect(await page.getByRole("radio").count()).toBe(3);
  for (const name of ["He/Him", "She/Her", "They/Them"]) {
    await expect(page.getByRole("radio", { name })).toBeVisible();
  }

  await page.getByRole("radio", { name: "They/Them" }).check();
  await fillNames(page, world);
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(1);
  expect((await myContacts(world))[0].gender).toBe("nonbinary");

  await adapter.openNewContactForm(page);
  await page.getByRole("radio", { name: "She/Her" }).check();
  await page.getByLabel("First name").fill("Her");
  await page.getByLabel("Last name").fill(`${world.token}-f`);
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(2);
  expect((await myContacts(world))[1].gender).toBe("female");
});

test("R-CONTACTS-13 the creation form has no status field and a contact created by hand has no status", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  await adapter.login(page, user);
  await adapter.openNewContactForm(page);

  await expect(page.getByRole("combobox", { name: "Status" })).toHaveCount(0);
  await expect(page.getByText("Status", { exact: true })).toHaveCount(0);

  await fillNames(page, world);
  await saveContact(page);
  await expect.poll(async () => (await myContacts(world)).length).toBe(1);
  expect((await myContacts(world))[0].status).toBeNull();
});
