import { test, expect } from "../support/fixtures";
import type { World } from "../support/world";
import { adapter } from "./adapters";
import { myContacts } from "./contacts-support";

// Importing contacts from a CSV file. Desktop only (the import button is a desktop feature).
// Every imported contact has the world token as last name, and every company and tag the
// test creates starts with it, which is how cleanup finds them again.

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "the import is a desktop feature");
});

const HEADER = [
  "first_name",
  "last_name",
  "gender",
  "title",
  "company",
  "email_work",
  "email_home",
  "email_other",
  "phone_work",
  "phone_home",
  "phone_other",
  "background",
  "avatar",
  "first_seen",
  "last_seen",
  "has_newsletter",
  "status",
  "tags",
  "linkedin_url",
];
type Column = (typeof HEADER)[number];

const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
const csv = (rows: string[][]) =>
  [HEADER.join(","), ...rows.map((r) => r.map(cell).join(","))].join("\n");
/** One CSV row; only the named columns are filled in. */
const row = (values: Partial<Record<Column, string>>) => HEADER.map((c) => values[c] ?? "");

const signedIn = async (world: World, page: import("@playwright/test").Page) => {
  const user = await world.createUser("importer");
  await adapter.login(page, user);
  return user;
};

const byFirstName = (contacts: Awaited<ReturnType<typeof myContacts>>, first: string) => {
  const found = contacts.find((c) => c.first_name === first);
  if (!found) throw new Error(`contact "${first}" was not imported`);
  return found;
};

test("R-CONTACTS-40 email_jsonb and phone_jsonb are built from the work, home and other columns, in that order, typed Work, Home and Other, skipping empty ones", async ({
  page,
  world,
}) => {
  await signedIn(world, page);
  const file = csv([
    row({
      first_name: "Full",
      last_name: world.token,
      email_work: "w@example.invalid",
      email_home: "h@example.invalid",
      email_other: "o@example.invalid",
      phone_work: "111",
      phone_home: "222",
      phone_other: "333",
    }),
    row({
      first_name: "Partial",
      last_name: world.token,
      email_home: "only-home@example.invalid",
      email_other: "other@example.invalid",
      phone_other: "999",
    }),
    row({ first_name: "Bare", last_name: world.token }),
  ]);

  const message = await adapter.importContactsCsv(page, file);

  expect(message).toContain("Imported 3 records, with 0 errors");
  const contacts = await myContacts(world);
  expect(byFirstName(contacts, "Full").email_jsonb).toEqual([
    { email: "w@example.invalid", type: "Work" },
    { email: "h@example.invalid", type: "Home" },
    { email: "o@example.invalid", type: "Other" },
  ]);
  expect(byFirstName(contacts, "Full").phone_jsonb).toEqual([
    { number: "111", type: "Work" },
    { number: "222", type: "Home" },
    { number: "333", type: "Other" },
  ]);
  expect(byFirstName(contacts, "Partial").email_jsonb).toEqual([
    { email: "only-home@example.invalid", type: "Home" },
    { email: "other@example.invalid", type: "Other" },
  ]);
  expect(byFirstName(contacts, "Partial").phone_jsonb).toEqual([{ number: "999", type: "Other" }]);
  expect(byFirstName(contacts, "Bare").email_jsonb).toEqual([]);
  expect(byFirstName(contacts, "Bare").phone_jsonb).toEqual([]);
});

test("R-CONTACTS-41 the company is resolved by its trimmed name: an existing one is reused, a new one is created once for the whole file, and an empty name leaves no company", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const existingName = `${world.token} Existing`;
  const existing = await world.createCompany(existingName, user.salesId);
  const newName = `${world.token} Brandnew`;
  const before = Date.now();
  const file = csv([
    row({ first_name: "A", last_name: world.token, company: `  ${existingName}  ` }),
    row({ first_name: "B", last_name: world.token, company: newName }),
    row({ first_name: "C", last_name: world.token, company: ` ${newName}` }),
    row({ first_name: "D", last_name: world.token, company: "" }),
  ]);

  const message = await adapter.importContactsCsv(page, file);

  expect(message).toContain("Imported 4 records, with 0 errors");
  const contacts = await myContacts(world);
  const companies = await world.admin
    .from("companies")
    .select("id,name,sales_id,created_at")
    .like("name", `${world.token}%`);
  expect(companies.data).toHaveLength(2);
  const created = companies.data!.find((c) => c.name === newName)!;
  expect(created.sales_id).toBe(user.salesId);
  expect(new Date(created.created_at).getTime()).toBeGreaterThanOrEqual(before - 5000);
  expect(byFirstName(contacts, "A").company_id).toBe(existing);
  expect(byFirstName(contacts, "B").company_id).toBe(created.id);
  expect(byFirstName(contacts, "C").company_id).toBe(created.id);
  expect(byFirstName(contacts, "D").company_id).toBeNull();
});

test("R-CONTACTS-42 the tags column is split on commas, trimmed, empty names are ignored and missing tags are created once with color #f9f9f9", async ({
  page,
  world,
}) => {
  await signedIn(world, page);
  const existing = await world.createTag("existing", "#123456");
  const x = `${world.token} x`;
  const y = `${world.token} y`;
  const file = csv([
    row({ first_name: "One", last_name: world.token, tags: ` ${x} , ${y},, ${world.token} existing` }),
    row({ first_name: "Two", last_name: world.token, tags: `${x}` }),
    row({ first_name: "Three", last_name: world.token, tags: " , " }),
  ]);

  const message = await adapter.importContactsCsv(page, file);

  expect(message).toContain("Imported 3 records, with 0 errors");
  const tags = await world.admin.from("tags").select("id,name,color").like("name", `${world.token}%`);
  const byName = new Map((tags.data ?? []).map((t) => [t.name as string, t]));
  expect([...byName.keys()].sort()).toEqual([x, y, `${world.token} existing`].sort());
  expect(byName.get(x)!.color).toBe("#f9f9f9");
  expect(byName.get(y)!.color).toBe("#f9f9f9");
  // The pre-existing tag is reused and keeps its color.
  expect(byName.get(`${world.token} existing`)).toMatchObject({ id: existing, color: "#123456" });

  const contacts = await myContacts(world);
  const ids = (name: string) => Number(byName.get(name)!.id);
  expect((byFirstName(contacts, "One").tags as number[]).map(Number).sort()).toEqual(
    [ids(x), ids(y), existing].sort(),
  );
  expect((byFirstName(contacts, "Two").tags as number[]).map(Number)).toEqual([ids(x)]);
  expect(byFirstName(contacts, "Three").tags).toEqual([]);
});

test("R-CONTACTS-43 empty first_seen and last_seen take one instant for the whole import, filled ones are converted to ISO, the owner is the importer and the avatar column is ignored", async ({
  page,
  world,
}) => {
  const user = await signedIn(world, page);
  const before = Date.now();
  const file = csv([
    row({ first_name: "Blank1", last_name: world.token, avatar: "https://avatar.invalid/ignored.png" }),
    row({ first_name: "Blank2", last_name: world.token }),
    row({
      first_name: "Dated",
      last_name: world.token,
      first_seen: "2024-03-05T10:00:00Z",
      last_seen: "2024-04-06",
    }),
  ]);

  await adapter.importContactsCsv(page, file);

  const after = Date.now();
  const contacts = await myContacts(world);
  const b1 = byFirstName(contacts, "Blank1");
  const b2 = byFirstName(contacts, "Blank2");
  for (const field of ["first_seen", "last_seen"] as const) {
    const t = new Date(b1[field]).getTime();
    expect(t).toBeGreaterThanOrEqual(before - 60_000);
    expect(t).toBeLessThanOrEqual(after + 1000);
    expect(b2[field]).toBe(b1[field]);
  }
  expect(b1.first_seen).toBe(b1.last_seen);
  const dated = byFirstName(contacts, "Dated");
  expect(new Date(dated.first_seen).toISOString()).toBe("2024-03-05T10:00:00.000Z");
  expect(new Date(dated.last_seen).toISOString()).toBe(new Date("2024-04-06").toISOString());
  for (const c of contacts) expect(c.sales_id).toBe(user.salesId);
  expect(b1.avatar?.src ?? "").not.toContain("avatar.invalid/ignored");
});

test("R-CONTACTS-44 a row the backend rejects fails alone and is not counted as imported", async ({
  page,
  world,
}) => {
  await signedIn(world, page);
  const file = csv([
    row({ first_name: "Good1", last_name: world.token }),
    // A value that is not a boolean is refused by the database.
    row({ first_name: "Refused", last_name: world.token, has_newsletter: "maybe" }),
    row({ first_name: "Good2", last_name: world.token }),
  ]);

  const message = await adapter.importContactsCsv(page, file);

  const names = (await myContacts(world)).map((c) => c.first_name).sort();
  expect(names).toEqual(["Good1", "Good2"]);
  expect(message).toContain("Imported 2 records");
});

test("R-CONTACTS-44 a date that cannot be parsed fails the whole batch of 10 rows, the earlier rows of the batch may stay, and the next batch is processed", async ({
  page,
  world,
}) => {
  await signedIn(world, page);
  const rows = Array.from({ length: 12 }, (_, i) =>
    row({
      first_name: `R${String(i + 1).padStart(2, "0")}`,
      last_name: world.token,
      // The third row of the first batch throws while it is being built.
      first_seen: i === 2 ? "not a date" : "",
    }),
  );

  const message = await adapter.importContactsCsv(page, csv(rows));

  expect(message).toContain("Imported 2 records, with 10 errors");
  await expect
    .poll(async () => (await myContacts(world)).map((c) => c.first_name).sort(), { timeout: 15_000 })
    .toEqual(["R01", "R02", "R11", "R12"]);
});

test("R-CONTACTS-44 a company cell that is only digits becomes a number and fails its whole batch", async ({
  page,
  world,
}) => {
  await signedIn(world, page);
  const file = csv([
    row({ first_name: "Digits", last_name: world.token, company: "12345" }),
    row({ first_name: "Neighbour", last_name: world.token }),
  ]);

  const message = await adapter.importContactsCsv(page, file);

  expect(message).toContain("Imported 0 records, with 2 errors");
  expect(await myContacts(world)).toEqual([]);
});

test("R-CONTACTS-45 no value is validated, but numeric looking cells are typed by the CSV parser except in the phone columns", async ({
  page,
  world,
}) => {
  await signedIn(world, page);
  const file = csv([
    row({
      first_name: "007",
      last_name: world.token,
      gender: "not-a-gender",
      title: "t",
      status: "not-a-status",
      linkedin_url: "this is not a url",
      email_work: "not-an-email",
      has_newsletter: "true",
      phone_work: "00349",
    }),
    row({ first_name: "Plain", last_name: world.token, has_newsletter: "false" }),
  ]);

  const message = await adapter.importContactsCsv(page, file);

  expect(message).toContain("Imported 2 records, with 0 errors");
  const contacts = await myContacts(world);
  // "007" was read as the number 7; the phone column kept its leading zeros.
  const typed = byFirstName(contacts, "7");
  expect(typed).toMatchObject({
    gender: "not-a-gender",
    status: "not-a-status",
    linkedin_url: "this is not a url",
    has_newsletter: true,
  });
  expect(typed.email_jsonb).toEqual([{ email: "not-an-email", type: "Work" }]);
  expect(typed.phone_jsonb).toEqual([{ number: "00349", type: "Work" }]);
  expect(byFirstName(contacts, "Plain").has_newsletter).toBe(false);
});
