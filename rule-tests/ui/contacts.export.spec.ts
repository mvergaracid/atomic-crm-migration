import { readFileSync } from "node:fs";
import Papa from "papaparse";
import { test, expect } from "../support/fixtures";
import { adapter } from "./adapters";
import { expectListed } from "./contacts-list-support";

// Exporting contacts: the CSV of the list and the vCard (a button of the contact edit page).
// Desktop only (both buttons live in desktop screens).

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "desktop layout only");
});

/** Clicks the button, waits for the download it triggers and returns its name and text. */
const downloadText = async (
  page: import("@playwright/test").Page,
  click: () => Promise<void>,
) => {
  const pending = page.waitForEvent("download", { timeout: 20_000 });
  await click();
  const download = await pending;
  const path = await download.path();
  return { name: download.suggestedFilename(), text: readFileSync(path, "utf8") };
};

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("R-CONTACTS-39 the CSV export has every contact field plus company, sales, tags and the first email and phone of each type, JSON columns as text and no search columns, and downloads as contacts", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const company = await world.createCompany(`${world.token} Exporter Inc`, user.salesId);
  const tagA = await world.createTag("alpha");
  const tagB = await world.createTag("beta");
  const emails = [
    { email: "first-work@example.invalid", type: "Work" },
    { email: "home@example.invalid", type: "Home" },
    { email: "second-work@example.invalid", type: "Work" },
  ];
  const phones = [
    { number: "111", type: "Other" },
    { number: "222", type: "Work" },
  ];
  await world.createContact(user.salesId, "Rich", world.token, {
    company_id: company,
    tags: [tagB, tagA],
    title: "Chief",
    background: "Likes, commas",
    status: "hot",
    email_jsonb: emails,
    phone_jsonb: phones,
  });
  await world.createContact(user.salesId, "Plain", world.token);
  await adapter.login(page, user);
  await adapter.openContactList(page);
  // The "Me" filter narrows the export to the contacts of this test user.
  await page.getByRole("button", { name: "Me", exact: true }).click();
  await expectListed(page, world, ["Rich", "Plain"]);

  const { name, text } = await downloadText(page, () =>
    page.getByRole("button", { name: "Export" }).click(),
  );

  expect(name).toBe("contacts.csv");
  const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });
  const fields = parsed.meta.fields ?? [];
  for (const column of [
    "first_name",
    "last_name",
    "title",
    "background",
    "status",
    "company",
    "sales",
    "tags",
    "email_work",
    "email_home",
    "email_other",
    "email_jsonb",
    "phone_work",
    "phone_home",
    "phone_other",
    "phone_jsonb",
  ]) {
    expect(fields).toContain(column);
  }
  expect(fields).not.toContain("email_fts");
  expect(fields).not.toContain("phone_fts");

  expect(parsed.data).toHaveLength(2);
  const rich = parsed.data.find((r) => r.first_name === "Rich")!;
  expect(rich.company).toBe(`${world.token} Exporter Inc`);
  expect(rich.sales).toBe(`${user.firstName} ${user.lastName}`);
  // Tag names follow the order of the tags of the contact, joined with comma and space.
  expect(rich.tags).toBe(`${world.token} beta, ${world.token} alpha`);
  expect(rich.email_work).toBe("first-work@example.invalid");
  expect(rich.email_home).toBe("home@example.invalid");
  expect(rich.email_other).toBe("");
  expect(rich.phone_work).toBe("222");
  expect(rich.phone_other).toBe("111");
  expect(rich.phone_home).toBe("");
  expect(JSON.parse(rich.email_jsonb)).toEqual(emails);
  expect(JSON.parse(rich.phone_jsonb)).toEqual(phones);
  expect(rich.title).toBe("Chief");
  expect(rich.background).toBe("Likes, commas");
  const plain = parsed.data.find((r) => r.first_name === "Plain")!;
  expect(plain.company).toBe("");
  expect(plain.tags).toBe("");
});

const unfold = (text: string) => text.replace(/\r\n /g, "");

test("R-CONTACTS-46 and R-CONTACTS-48 the vCard is a 3.0 card with name, title, organization, typed emails and phones, URL and escaped note, CRLF separated, saved as first_last.vcf", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const company = await world.createCompany(`${world.token} Card Corp`, user.salesId);
  const id = await world.createContact(user.salesId, "Vee", world.token, {
    company_id: company,
    title: "CTO, Jr",
    linkedin_url: "https://linkedin.example.invalid/in/vee",
    background: "line one\nline, two; three \\ end",
    email_jsonb: [
      { email: "w@example.invalid", type: "Work" },
      { email: "h@example.invalid", type: "Home" },
    ],
    phone_jsonb: [{ number: "+34 600", type: "Other" }],
  });
  await adapter.login(page, user);
  await adapter.openEditContact(page, id);

  const { name, text } = await downloadText(page, () =>
    page.getByRole("button", { name: "Export to vCard" }).click(),
  );

  expect(name).toBe(`Vee_${world.token}.vcf`);
  const lines = text.split("\r\n");
  expect(lines[0]).toBe("BEGIN:VCARD");
  expect(lines[1]).toBe("VERSION:3.0");
  expect(lines).toContain(`N:${world.token};Vee;;;`);
  expect(lines).toContain(`FN:Vee ${world.token}`);
  expect(lines).toContain("TITLE:CTO, Jr");
  expect(lines).toContain(`ORG:${world.token} Card Corp`);
  expect(lines).toContain("EMAIL;TYPE=WORK:w@example.invalid");
  expect(lines).toContain("EMAIL;TYPE=HOME:h@example.invalid");
  expect(lines).toContain("TEL;TYPE=OTHER:+34 600");
  expect(lines).toContain("URL:https://linkedin.example.invalid/in/vee");
  expect(lines).toContain("NOTE:line one\\nline\\, two\\; three \\\\ end");
  expect(lines[lines.length - 1]).toBe("END:VCARD");
  // Every line break is a CRLF.
  expect(text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
});

test("R-CONTACTS-46 a contact without title, company, url or note has none of those lines", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const id = await world.createContact(user.salesId, "Bare", world.token);
  await adapter.login(page, user);
  await adapter.openEditContact(page, id);

  const { text } = await downloadText(page, () =>
    page.getByRole("button", { name: "Export to vCard" }).click(),
  );

  const lines = text.split("\r\n");
  expect(lines).toEqual([
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:${world.token};Bare;;;`,
    `FN:Bare ${world.token}`,
    "END:VCARD",
  ]);
});

const withAvatar = async (
  world: Parameters<Parameters<typeof test>[2]>[0]["world"],
  salesId: number,
) =>
  world.createContact(salesId, "Pic", world.token, {
    avatar: { src: "https://avatar.invalid/photo.png" },
  });

test("R-CONTACTS-47 the avatar is downloaded and embedded as a base64 PHOTO folded to 75 characters", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const id = await withAvatar(world, user.salesId);
  await adapter.login(page, user);
  await page.route("https://avatar.invalid/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/png",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: PNG,
    }),
  );
  await adapter.openEditContact(page, id);

  const { text } = await downloadText(page, () =>
    page.getByRole("button", { name: "Export to vCard" }).click(),
  );

  const unfolded = unfold(text).split("\r\n");
  expect(unfolded).toContain(`PHOTO;ENCODING=b;TYPE=PNG:${PNG.toString("base64")}`);
  const raw = text.split("\r\n");
  const start = raw.findIndex((l) => l.startsWith("PHOTO;"));
  expect(raw[start].length).toBe(75);
  expect(raw[start + 1].startsWith(" ")).toBe(true);
});

test("R-CONTACTS-47 the photo is left out when the download fails, and an HTTP error response is embedded as if it were the image", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const id = await withAvatar(world, user.salesId);
  await adapter.login(page, user);
  await adapter.openEditContact(page, id);

  // Network failure: no photo.
  await page.route("https://avatar.invalid/**", (route) => route.abort());
  const failed = await downloadText(page, () =>
    page.getByRole("button", { name: "Export to vCard" }).click(),
  );
  expect(failed.text).not.toContain("PHOTO");
  expect(failed.text).toContain("END:VCARD");

  // HTTP 404: the response body is embedded with the type of that response.
  await page.unroute("https://avatar.invalid/**");
  await page.route("https://avatar.invalid/**", (route) =>
    route.fulfill({
      status: 404,
      contentType: "text/plain",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: "nope",
    }),
  );
  const notFound = await downloadText(page, () =>
    page.getByRole("button", { name: "Export to vCard" }).click(),
  );
  expect(unfold(notFound.text).split("\r\n")).toContain(
    `PHOTO;ENCODING=b;TYPE=PLAIN:${Buffer.from("nope").toString("base64")}`,
  );
});

// SUSPECTED DEFECT (R-CONTACTS-49): contactModel.ts calls type.toUpperCase() on the type of every
// email and phone, so an entry without a type throws and no file is produced. This test pins
// today's behavior; whether the migrated version keeps it or fixes it is the user's call.
test("R-CONTACTS-49 (suspected defect) the vCard export fails and downloads nothing when an email has no type", async ({
  page,
  world,
}) => {
  const user = await world.createUser("seller");
  const id = await world.createContact(user.salesId, "Untyped", world.token, {
    email_jsonb: [{ email: "no-type@example.invalid", type: null }],
  });
  await adapter.login(page, user);
  await adapter.openEditContact(page, id);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let downloaded = false;
  page.on("download", () => {
    downloaded = true;
  });

  await page.getByRole("button", { name: "Export to vCard" }).click();
  await expect.poll(() => errors.length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1500);

  expect(downloaded).toBe(false);
  expect(errors.join("\n")).toContain("toUpperCase");
});
