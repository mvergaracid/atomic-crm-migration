import { afterEach, describe, expect, it, vi } from "vitest";
import { createDataProvider } from "@/components/atomic-crm/providers/fakerest/dataProvider";

// Behavior of the FakeRest (demo) data provider for contact related rules (R-CONTACTS-59, 61,
// 62, 63 and 64). Each test builds its own in-memory database, so nothing is shared between tests.
// The React app has this provider in demo mode; the Angular app has none (stack.json), so these
// rules can only be judged on the original.

const NOW = "2030-01-01T00:00:00.000Z";

const emptyDb = (overrides: Record<string, unknown[]> = {}) =>
  ({
    companies: [],
    contacts: [],
    contact_notes: [],
    deals: [],
    deal_notes: [],
    sales: [],
    tags: [],
    tasks: [],
    configuration: [],
    ...overrides,
  }) as any;

const provider = (db: any) =>
  createDataProvider({
    db,
    latency: 0,
    silent: true,
    authProvider: { getIdentity: async () => ({ id: 1, fullName: "Test" }) },
  });

const page = { pagination: { page: 1, perPage: 1000 }, sort: { field: "id", order: "ASC" as const } };

const all = async (dataProvider: any, resource: string): Promise<any[]> =>
  (await dataProvider.getList(resource, page)).data;

const one = async (dataProvider: any, resource: string, id: number): Promise<any> =>
  (await dataProvider.getOne(resource, { id })).data;

const company = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Company ${id}`,
  created_at: NOW,
  nb_deals: 0,
  nb_contacts: 0,
  ...extra,
});

const contact = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  first_name: `First${id}`,
  last_name: `Last${id}`,
  email_jsonb: [],
  phone_jsonb: [],
  tags: [],
  first_seen: NOW,
  last_seen: NOW,
  sales_id: 1,
  nb_tasks: 0,
  ...extra,
});

const task = (id: number, contactId: number, extra: Record<string, unknown> = {}) => ({
  id,
  contact_id: contactId,
  type: "email",
  text: `Task ${id}`,
  due_date: NOW,
  done_date: null,
  sales_id: 1,
  created_at: NOW,
  ...extra,
});

const deal = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Deal ${id}`,
  company_id: 1,
  contact_ids: [],
  categories: [],
  stage: "opportunity",
  amount: 100,
  index: id,
  sales_id: 1,
  created_at: NOW,
  updated_at: NOW,
  ...extra,
});

describe("FakeRest data provider, contact merge", () => {
  it("R-CONTACTS-59 merging moves the tasks and notes to the winner and deletes the loser, but leaves the deals on the deleted contact and updates no counter", async () => {
    const db = emptyDb({
      companies: [company(1, { nb_contacts: 2 })],
      contacts: [
        contact(1, { nb_tasks: 1, company_id: 1, company_name: "Company 1" }),
        contact(2, { nb_tasks: 2, company_id: 1, company_name: "Company 1" }),
      ],
      tasks: [task(1, 1), task(2, 2), task(3, 2)],
      contact_notes: [
        { id: 1, contact_id: 2, text: "loser note", date: NOW, sales_id: 1, status: "cold" },
      ],
      deals: [deal(1, { contact_ids: [2] }), deal(2, { contact_ids: [1, 2] })],
    });
    const dataProvider = provider(db);

    await dataProvider.mergeContacts(2, 1);

    expect((await all(dataProvider, "contacts")).map((c) => c.id)).toEqual([1]);
    expect((await all(dataProvider, "tasks")).map((t) => t.contact_id)).toEqual([1, 1, 1]);
    expect((await all(dataProvider, "contact_notes")).map((n) => n.contact_id)).toEqual([1]);
    // SUSPECTED DEFECT: the raw FakeRest provider does not understand the "contact_ids@cs"
    // filter, finds no deal and so keeps pointing them at the deleted contact.
    expect((await all(dataProvider, "deals")).map((d) => d.contact_ids)).toEqual([[2], [1, 2]]);
    // No callbacks run: counters are not recomputed.
    expect((await one(dataProvider, "contacts", 1)).nb_tasks).toBe(1);
    expect((await one(dataProvider, "companies", 1)).nb_contacts).toBe(2);
  });

  it("R-CONTACTS-59 the merged contact takes the winner's values unless null, unites emails, phones and tags, and keeps the loser's last_seen when the winner's is not greater", async () => {
    const db = emptyDb({
      contacts: [
        contact(1, {
          title: null,
          background: "winner bg",
          email_jsonb: [{ email: "a@example.invalid", type: "Work" }],
          phone_jsonb: [{ number: "1", type: "Work" }],
          tags: [1, 2],
          last_seen: "2020-01-01T00:00:00.000Z",
        }),
        contact(2, {
          title: "Loser title",
          background: "loser bg",
          email_jsonb: [
            { email: "a@example.invalid", type: "Home" },
            { email: "b@example.invalid", type: "Home" },
          ],
          phone_jsonb: [{ number: "2", type: "Home" }],
          tags: [2, 3],
          last_seen: "2024-01-01T00:00:00.000Z",
        }),
      ],
    });
    const dataProvider = provider(db);

    await dataProvider.mergeContacts(2, 1);

    const merged = await one(dataProvider, "contacts", 1);
    expect(merged.title).toBe("Loser title");
    expect(merged.background).toBe("winner bg");
    expect(merged.email_jsonb.map((e: any) => `${e.email}:${e.type}`)).toEqual([
      "a@example.invalid:Work",
      "b@example.invalid:Home",
    ]);
    expect(merged.phone_jsonb.map((p: any) => p.number)).toEqual(["1", "2"]);
    expect(merged.tags).toEqual([1, 2, 3]);
    expect(merged.last_seen).toBe("2024-01-01T00:00:00.000Z");
  });

  it("R-CONTACTS-59 (suspected defect) last_seen is compared with greater-than without treating nulls: a winner with a date and a loser without one ends up with no last_seen", async () => {
    const db = emptyDb({
      contacts: [contact(1, { last_seen: "2024-01-01T00:00:00.000Z" }), contact(2, { last_seen: null })],
    });
    const dataProvider = provider(db);

    await dataProvider.mergeContacts(2, 1);

    expect((await one(dataProvider, "contacts", 1)).last_seen).toBeNull();
  });
});

describe("FakeRest data provider, contact avatar", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Answers fetch calls by URL: the Gravatar URL and the favicon.ico URL can be made to succeed. */
  const stubFetch = (ok: { gravatar?: boolean; favicon?: boolean }) => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        const succeeds = url.includes("gravatar.com") ? ok.gravatar : ok.favicon;
        return { ok: Boolean(succeeds), status: succeeds ? 200 : 404 } as Response;
      }),
    );
    return calls;
  };

  const create = async (data: Record<string, unknown>) => {
    const dataProvider = provider(emptyDb());
    const { data: created } = await dataProvider.create("contacts", { data: data as any });
    return { dataProvider, created };
  };

  it("R-CONTACTS-61 a new contact with emails gets the Gravatar of its first email when Gravatar answers", async () => {
    stubFetch({ gravatar: true });

    const { created } = await create({
      first_name: "Ann",
      last_name: "A",
      email_jsonb: [{ email: "ann@example.invalid", type: "Work" }],
    });

    expect(created.avatar.src).toMatch(/^https:\/\/www\.gravatar\.com\/avatar\/[0-9a-f]{64}\?d=404$/);
  });

  it("R-CONTACTS-61 without a Gravatar the avatar is the favicon of the email domain, trying the next email when the domain is not supported", async () => {
    const calls = stubFetch({ gravatar: false, favicon: false });

    const { created } = await create({
      first_name: "Ann",
      last_name: "A",
      email_jsonb: [
        { email: "ann@gmail.com", type: "Home" }, // gmail.com has no useful favicon: skipped
        { email: "ann@corp.example.invalid", type: "Work" },
      ],
    });

    expect(created.avatar.src).toBe("https://favicon.show/corp.example.invalid");
    expect(calls.filter((u) => u.includes("gravatar.com"))).toHaveLength(2);
  });

  it("R-CONTACTS-61 when nothing is found the avatar is saved with an undefined src", async () => {
    stubFetch({ gravatar: false });

    const { created } = await create({
      first_name: "Ann",
      last_name: "A",
      email_jsonb: [{ email: "ann@gmail.com", type: "Home" }],
    });

    expect(created.avatar).toEqual({ src: undefined });
    expect(created.avatar.src).toBeUndefined();
  });

  it("R-CONTACTS-61 an avatar that already has a src, or a contact without emails, is left alone and nothing is fetched", async () => {
    const calls = stubFetch({ gravatar: true });

    const withSrc = await create({
      first_name: "Ann",
      last_name: "A",
      avatar: { src: "https://avatars.example.invalid/mine.png" },
      email_jsonb: [{ email: "ann@example.invalid", type: "Work" }],
    });
    const noEmail = await create({ first_name: "Bob", last_name: "B", email_jsonb: [] });

    expect(withSrc.created.avatar.src).toBe("https://avatars.example.invalid/mine.png");
    expect(noEmail.created.avatar).toBeUndefined();
    expect(calls).toEqual([]);
  });

  it("R-CONTACTS-61 updating a contact that has emails and no avatar src computes it as well", async () => {
    stubFetch({ gravatar: true });
    const db = emptyDb({ contacts: [contact(1)] });
    const dataProvider = provider(db);
    const previousData = await one(dataProvider, "contacts", 1);

    const { data } = await dataProvider.update("contacts", {
      id: 1,
      data: { ...previousData, email_jsonb: [{ email: "ann@example.invalid", type: "Work" }] },
      previousData,
    });

    expect(data.avatar.src).toContain("https://www.gravatar.com/avatar/");
  });
});

describe("FakeRest data provider, contact fields and counters", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("R-CONTACTS-62 a new contact without dates gets the current date as first_seen and last_seen; given dates are kept", async () => {
    const dataProvider = provider(emptyDb());
    const before = Date.now();

    const { data: automatic } = await dataProvider.create("contacts", {
      data: { first_name: "Auto", last_name: "A", email_jsonb: [] } as any,
    });
    const { data: given } = await dataProvider.create("contacts", {
      data: {
        first_name: "Given",
        last_name: "G",
        email_jsonb: [],
        first_seen: "2015-05-05T00:00:00.000Z",
        last_seen: "2016-06-06T00:00:00.000Z",
      } as any,
    });

    for (const field of ["first_seen", "last_seen"]) {
      const time = new Date(automatic[field]).getTime();
      expect(time).toBeGreaterThanOrEqual(before);
      expect(time).toBeLessThanOrEqual(Date.now());
    }
    expect(given.first_seen).toBe("2015-05-05T00:00:00.000Z");
    expect(given.last_seen).toBe("2016-06-06T00:00:00.000Z");
  });

  it("R-CONTACTS-62 creating or updating a contact with a company copies the company name into company_name", async () => {
    const dataProvider = provider(
      emptyDb({ companies: [company(1, { name: "Acme" }), company(2, { name: "Globex" })] }),
    );

    const { data: created } = await dataProvider.create("contacts", {
      data: { first_name: "Ann", last_name: "A", email_jsonb: [], company_id: 1 } as any,
    });
    expect(created.company_name).toBe("Acme");

    const { data: moved } = await dataProvider.update("contacts", {
      id: created.id,
      data: { ...created, company_id: 2 },
      previousData: created,
    });
    expect(moved.company_name).toBe("Globex");

    const { data: without } = await dataProvider.create("contacts", {
      data: { first_name: "Bob", last_name: "B", email_jsonb: [] } as any,
    });
    expect(without.company_name).toBeUndefined();
  });

  it("R-CONTACTS-63 the contact's nb_tasks follows tasks created, marked done or undone and deleted", async () => {
    const dataProvider = provider(emptyDb({ contacts: [contact(1)] }));
    const nbTasks = async () => (await one(dataProvider, "contacts", 1)).nb_tasks;

    const { data: created } = await dataProvider.create("tasks", {
      data: { contact_id: 1, text: "t", type: "email", due_date: NOW, sales_id: 1 } as any,
    });
    expect(await nbTasks()).toBe(1);

    const { data: done } = await dataProvider.update("tasks", {
      id: created.id,
      data: { ...created, done_date: NOW },
      previousData: created,
    });
    expect(await nbTasks()).toBe(0);

    const { data: undone } = await dataProvider.update("tasks", {
      id: created.id,
      data: { ...done, done_date: null },
      previousData: done,
    });
    expect(await nbTasks()).toBe(1);

    // Editing the text without changing its state does not touch the counter.
    const { data: renamed } = await dataProvider.update("tasks", {
      id: created.id,
      data: { ...undone, text: "renamed" },
      previousData: undone,
    });
    expect(await nbTasks()).toBe(1);

    await dataProvider.delete("tasks", { id: created.id, previousData: renamed });
    expect(await nbTasks()).toBe(0);
  });

  it("R-CONTACTS-63 deleting a task that is already done leaves nb_tasks alone", async () => {
    const dataProvider = provider(
      emptyDb({ contacts: [contact(1, { nb_tasks: 3 })], tasks: [task(1, 1, { done_date: NOW })] }),
    );

    await dataProvider.delete("tasks", { id: 1, previousData: task(1, 1, { done_date: NOW }) });

    expect((await one(dataProvider, "contacts", 1)).nb_tasks).toBe(3);
  });

  it("R-CONTACTS-63 the company's nb_contacts follows contacts created, moved to another company and deleted", async () => {
    const dataProvider = provider(emptyDb({ companies: [company(1), company(2)] }));
    const count = async (id: number) => (await one(dataProvider, "companies", id)).nb_contacts;

    const { data: created } = await dataProvider.create("contacts", {
      data: { first_name: "Ann", last_name: "A", email_jsonb: [], company_id: 1 } as any,
    });
    expect([await count(1), await count(2)]).toEqual([1, 0]);

    const { data: moved } = await dataProvider.update("contacts", {
      id: created.id,
      data: { ...created, company_id: 2 },
      previousData: created,
    });
    expect([await count(1), await count(2)]).toEqual([0, 1]);

    await dataProvider.delete("contacts", { id: created.id, previousData: moved });
    expect([await count(1), await count(2)]).toEqual([0, 0]);
  });
});

describe("FakeRest data provider, getMany", () => {
  it("R-CONTACTS-64 getMany on contacts and tags ignores ids that do not exist instead of failing", async () => {
    const dataProvider = provider(
      emptyDb({
        contacts: [contact(2)],
        tags: [{ id: 5, name: "lead", color: "#000" }],
      }),
    );

    const contacts = await dataProvider.getMany("contacts", { ids: [1, 2, 99] });
    const tags = await dataProvider.getMany("tags", { ids: [5, 6] });

    expect(contacts.data.map((c: any) => c.id)).toEqual([2]);
    expect(tags.data.map((t: any) => t.id)).toEqual([5]);
  });
});
