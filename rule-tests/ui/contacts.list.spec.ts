import { test, expect } from "../support/fixtures";
import { adapter } from "./adapters";
import { setClock, WEDNESDAY } from "./support";
import {
  expectListed,
  listedFirstNames,
  rows,
  searchBox,
  searchContacts,
  urlFilter,
} from "./contacts-list-support";

// The contact list: text search, paging and sorting, filters and the empty states.
// Every contact a test creates has the world token as last name, and the tests narrow the
// list to them by typing the token in the name search (the shared database holds other
// contacts), except the mobile ones, which have no search box and use the "sales_id" filter.

const isoHoursFromNow = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

test.describe("desktop list", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, "desktop layout only");
  });

  test("R-CONTACTS-26 the name search matches a substring of first name, last name, company, title, email, phone or background, and one matching word is enough", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const t = world.token.slice(2, 10);
    const words = {
      background: `bgx${t}`,
      title: `ttl${t}`,
      company: `cmp${t}`,
      email: `eml${t}`,
      phone: `${700000000 + (parseInt(t.slice(0, 6), 16) % 99999999)}`,
    };
    const companyId = await world.createCompany(`${world.token} ${words.company}`, user.salesId);
    await world.createContact(user.salesId, "Bg", world.token, { background: `likes ${words.background}s` });
    await world.createContact(user.salesId, "Ttl", world.token, { title: `Chief ${words.title}` });
    await world.createContact(user.salesId, "Cmp", world.token, { company_id: companyId });
    await world.createContact(user.salesId, "Eml", world.token, {
      email_jsonb: [{ email: `me.${words.email}@example.invalid`, type: "Work" }],
    });
    await world.createContact(user.salesId, "Phn", world.token, {
      phone_jsonb: [{ number: words.phone, type: "Home" }],
    });
    await world.createContact(user.salesId, "Nothing", world.token);
    await adapter.login(page, user);
    await adapter.openContactList(page);

    // A fragment of the word is enough (substring, not prefix).
    await searchContacts(page, words.background.slice(2));
    await expectListed(page, world, ["Bg"]);
    await searchContacts(page, words.title.slice(1, -1));
    await expectListed(page, world, ["Ttl"]);
    await searchContacts(page, words.company.slice(1));
    await expectListed(page, world, ["Cmp"]);
    await searchContacts(page, words.email);
    await expectListed(page, world, ["Eml"]);
    await searchContacts(page, words.phone.slice(2));
    await expectListed(page, world, ["Phn"]);
    // The first name and the last name are searched too.
    await searchContacts(page, "Nothing");
    await expectListed(page, world, ["Nothing"]);

    // Several words are combined with OR: one match in one column is enough.
    await searchContacts(page, `${words.background} ${words.title} zzz-no-match-${t}`);
    await expectListed(page, world, ["Bg", "Ttl"]);
  });

  test("R-CONTACTS-28 the list shows 25 contacts per page, the most recently seen first", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const names: string[] = [];
    for (let i = 1; i <= 27; i++) {
      const name = `C${String(i).padStart(2, "0")}`;
      names.push(name);
      // C01 is the most recent.
      await world.createContact(user.salesId, name, world.token, { last_seen: isoHoursFromNow(i) });
    }
    await adapter.login(page, user);
    await adapter.openContactList(page);
    await searchContacts(page, world.token);

    await expectListed(page, world, names.slice(0, 25), true);
    await expect(page.getByText("1-25 of 27")).toBeVisible();

    await page.getByRole("link", { name: "Go to next page" }).or(page.getByRole("button", { name: "Go to next page" })).first().click();
    await expectListed(page, world, names.slice(25), true);
    await expect(page.getByText("26-27 of 27")).toBeVisible();
  });

  test("R-CONTACTS-29 the list can be sorted by first name, last name or last seen", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    await world.createContact(user.salesId, "Bravo", world.token, { last_seen: isoHoursFromNow(1) });
    await world.createContact(user.salesId, "Alpha", world.token, { last_seen: isoHoursFromNow(3) });
    await world.createContact(user.salesId, "Charlie", world.token, { last_seen: isoHoursFromNow(2) });
    await adapter.login(page, user);
    await adapter.openContactList(page);
    await searchContacts(page, world.token);
    await expectListed(page, world, ["Bravo", "Charlie", "Alpha"], true);

    await page.getByRole("button", { name: /^Sort by/ }).click();
    await expect(page.getByRole("menuitem")).toHaveText([
      "First name ascending",
      "Last name ascending",
      "Last seen ascending",
    ]);

    await page.getByRole("menuitem", { name: "First name ascending" }).click();
    await expectListed(page, world, ["Alpha", "Bravo", "Charlie"], true);
  });

  test("R-CONTACTS-30 the last activity filter has five ranges bounded by the end of yesterday and the start of the week, month and previous month", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    // The browser clock is Wednesday 2026-12-02 12:00 UTC; the week starts on Sunday.
    await setClock(page, WEDNESDAY);
    const at = (name: string, iso: string) =>
      world.createContact(user.salesId, name, world.token, { last_seen: iso });
    await at("Today", "2026-12-02T10:00:00.000Z");
    await at("Monday", "2026-11-30T10:00:00.000Z");
    await at("Sunday", "2026-11-29T01:00:00.000Z");
    await at("Saturday", "2026-11-28T23:00:00.000Z");
    await at("EarlyNov", "2026-11-15T12:00:00.000Z");
    await at("October", "2026-10-15T12:00:00.000Z");
    await adapter.login(page, user);
    await adapter.openContactList(page);
    await searchContacts(page, world.token);
    await expectListed(page, world, ["Today", "Monday", "Sunday", "Saturday", "EarlyNov", "October"]);

    const filter = async (label: string, expected: string[]) => {
      const button = page.getByRole("button", { name: label, exact: true });
      await button.click();
      await expectListed(page, world, expected);
      await button.click();
      await expectListed(page, world, ["Today", "Monday", "Sunday", "Saturday", "EarlyNov", "October"]);
    };
    await filter("Today", ["Today"]);
    await filter("This week", ["Today", "Monday", "Sunday"]);
    await filter("Before this week", ["Saturday", "EarlyNov", "October"]);
    await filter("Before this month", ["Monday", "Sunday", "Saturday", "EarlyNov", "October"]);
    await filter("Before last month", ["October"]);
  });

  test("R-CONTACTS-31 the list filters by status and by tag, and offers only the first 10 tags by name", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const tagIds: number[] = [];
    // Names start with "0000" so that they sort before any other tag; the 11th is left out.
    for (let i = 1; i <= 11; i++) {
      tagIds.push(await world.createTag(`t${String(i).padStart(2, "0")}`));
    }
    await world.createContact(user.salesId, "HotOne", world.token, { status: "hot", tags: [tagIds[0]] });
    await world.createContact(user.salesId, "ColdOne", world.token, { status: "cold", tags: [tagIds[1]] });
    await world.createContact(user.salesId, "ColdTwo", world.token, { status: "cold", tags: [tagIds[0], tagIds[1]] });
    await adapter.login(page, user);
    await adapter.openContactList(page);
    await searchContacts(page, world.token);
    await expectListed(page, world, ["HotOne", "ColdOne", "ColdTwo"]);

    await page.getByRole("button", { name: /^Hot/ }).click();
    await expectListed(page, world, ["HotOne"]);
    await page.getByRole("button", { name: /^Hot/ }).click();
    await expectListed(page, world, ["HotOne", "ColdOne", "ColdTwo"]);
    await page.getByRole("button", { name: /^Cold/ }).click();
    await expectListed(page, world, ["ColdOne", "ColdTwo"]);
    await page.getByRole("button", { name: /^Cold/ }).click();
    await expectListed(page, world, ["HotOne", "ColdOne", "ColdTwo"]);

    // Tags: only the first 10 by name are offered as filters.
    const tagButton = (index: number) =>
      page.getByRole("button", { name: `${world.token} t${String(index).padStart(2, "0")}` });
    await expect(tagButton(10)).toBeVisible();
    await expect(tagButton(11)).toHaveCount(0);
    await tagButton(1).click();
    await expectListed(page, world, ["HotOne", "ColdTwo"]);
    await tagButton(1).click();
    await expectListed(page, world, ["HotOne", "ColdOne", "ColdTwo"]);
    await tagButton(2).click();
    await expectListed(page, world, ["ColdOne", "ColdTwo"]);
  });

  test("R-CONTACTS-32 the list filters by pending tasks and by account manager (Me, plus the other salespeople for an administrator)", async ({
    page,
    world,
  }) => {
    const admin = await world.createUser("admin");
    await world.makeAdmin(admin);
    const other = await world.createUser("other");
    const mine = await world.createContact(admin.salesId, "Mine", world.token);
    await world.createContact(admin.salesId, "MineDone", world.token);
    await world.createContact(other.salesId, "Theirs", world.token);
    await world.createTask(mine, { text: "pending one", sales_id: admin.salesId });
    const doneTarget = (await world.admin.from("contacts").select("id").eq("first_name", "MineDone").like("last_name", world.token)).data![0].id;
    await world.createTask(doneTarget, { text: "done one", done_date: new Date().toISOString(), sales_id: admin.salesId });
    await adapter.login(page, admin);
    await adapter.openContactList(page);
    await searchContacts(page, world.token);
    await expectListed(page, world, ["Mine", "MineDone", "Theirs"]);

    await page.getByRole("button", { name: "With pending tasks" }).click();
    await expectListed(page, world, ["Mine"]);
    await page.getByRole("button", { name: "With pending tasks" }).click();
    await expectListed(page, world, ["Mine", "MineDone", "Theirs"]);

    await page.getByRole("button", { name: "Me", exact: true }).click();
    await expectListed(page, world, ["Mine", "MineDone"]);
    await page.getByRole("button", { name: "Me", exact: true }).click();
    await expectListed(page, world, ["Mine", "MineDone", "Theirs"]);

    // An administrator also sees the other active salespeople.
    await page.getByRole("button", { name: `${other.firstName} ${other.lastName}` }).click();
    await expectListed(page, world, ["Theirs"]);
  });

  test("R-CONTACTS-32 (non administrator) the other salespeople are not offered as filters", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    const other = await world.createUser("other");
    await world.createContact(other.salesId, "Theirs", world.token);
    await adapter.login(page, user);
    await adapter.openContactList(page);
    await searchContacts(page, world.token);
    await expectListed(page, world, ["Theirs"]);

    await expect(page.getByRole("button", { name: "Me", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: `${other.firstName} ${other.lastName}` })).toHaveCount(0);
  });

  test("R-CONTACTS-33 the name search box is shown on desktop and keeps a q filter that comes from the URL", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    await world.createContact(user.salesId, "Found", world.token);
    await adapter.login(page, user);
    await page.goto(`/#/contacts?filter=${encodeURIComponent(JSON.stringify({ q: world.token }))}`);
    await expect(searchBox(page)).toHaveValue(world.token);
    await expectListed(page, world, ["Found"]);
  });

  test("R-CONTACTS-34 an empty list without filters shows the invitation to create the first contact and to import; with filters it only says that nothing was found", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    await adapter.login(page, user);
    // The shared database always holds other contacts: answer the list requests with no rows.
    const emptyList = (route: import("@playwright/test").Route) =>
      route.request().method() === "GET"
        ? route.fulfill({
            status: 200,
            contentType: "application/json",
            headers: { "Content-Range": "*/0" },
            body: "[]",
          })
        : route.continue();
    const isSummary = (url: URL) => url.pathname === "/rest/v1/contacts_summary";
    await page.route(isSummary, emptyList);

    await page.goto("/#/contacts");
    await expect(page.getByText("It seems your contact list is empty.")).toBeVisible();
    await expect(page.getByRole("link", { name: "New Contact" }).or(page.getByRole("link", { name: "Create contact" })).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Import CSV" }).first()).toBeVisible();

    // With a filter that nothing satisfies (answered by the real backend) only a message shows.
    await page.unroute(isSummary, emptyList);
    const nothing = { q: `${world.token}-no-such-contact` };
    await page.goto(`/#/contacts?filter=${encodeURIComponent(JSON.stringify(nothing))}`);
    await expect(page.getByText("No contacts found")).toBeVisible();
    await expect(page.getByText("It seems your contact list is empty.")).toHaveCount(0);
  });
});

test.describe("mobile list", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, "mobile layout only");
  });

  test("R-CONTACTS-33 on mobile there is no name search and a q filter from the URL is dropped while the other filters are kept", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    await world.createContact(user.salesId, "Seen", world.token, { status: "hot" });
    await adapter.login(page, user);
    const filter = { q: "something", status: "hot", sales_id: user.salesId };
    await page.goto(`/#/contacts?filter=${encodeURIComponent(JSON.stringify(filter))}`);

    await expect.poll(() => urlFilter(page)).toEqual({ status: "hot", sales_id: user.salesId });
    await expect(rows(page, world)).toHaveCount(1);
    await expect(searchBox(page)).toHaveCount(0);
  });

  test("R-CONTACTS-28 on mobile the list loads 25 contacts at a time as the user scrolls", async ({
    page,
    world,
  }) => {
    const user = await world.createUser("seller");
    for (let i = 1; i <= 27; i++) {
      await world.createContact(user.salesId, `C${String(i).padStart(2, "0")}`, world.token, {
        last_seen: isoHoursFromNow(i),
      });
    }
    await adapter.login(page, user);
    await page.goto(`/#/contacts?filter=${encodeURIComponent(JSON.stringify({ sales_id: user.salesId }))}`);

    await expect(rows(page, world)).toHaveCount(25);
    expect((await listedFirstNames(page, world))[0]).toBe("C01");
    await rows(page, world).last().scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 5000);
    await expect(rows(page, world)).toHaveCount(27);
  });
});
