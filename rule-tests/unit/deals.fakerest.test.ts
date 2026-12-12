import { describe, expect, it } from "vitest";
import { createDataProvider } from "@/components/atomic-crm/providers/fakerest/dataProvider";

// Behavior of the FakeRest (demo) data provider for deal related rules. Each test builds its own
// in-memory database, so nothing is shared between tests.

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

/** Everything the provider holds for a resource (it keeps its own copy of the database). */
const all = async (dataProvider: any, resource: string): Promise<any[]> =>
  (await dataProvider.getList(resource, page)).data;

const company = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Company ${id}`,
  created_at: NOW,
  nb_deals: 0,
  nb_contacts: 0,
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

describe("FakeRest data provider, deal rules", () => {
  it("R-DEALS-58 deleting a salesperson hands deals, companies, contacts and contact notes to the chosen user but not deal notes", async () => {
    const db = emptyDb({
      sales: [
        { id: 1, first_name: "Leaver", last_name: "A", email: "a@example.com", administrator: false },
        { id: 2, first_name: "Heir", last_name: "B", email: "b@example.com", administrator: false },
      ],
      companies: [company(1, { sales_id: 1 })],
      contacts: [{ id: 1, first_name: "C", last_name: "D", sales_id: 1, company_id: 1 }],
      contact_notes: [{ id: 1, contact_id: 1, text: "note", date: NOW, sales_id: 1, status: "cold" }],
      deals: [deal(1, { sales_id: 1 })],
      deal_notes: [{ id: 1, deal_id: 1, text: "deal note", date: NOW, sales_id: 1 }],
    });
    const dataProvider = provider(db);

    await dataProvider.delete("sales", { id: 1, meta: { identity: { id: 2 } } } as any);

    expect((await all(dataProvider, "sales")).map((s) => s.id)).toEqual([2]);
    expect((await all(dataProvider, "companies"))[0].sales_id).toBe(2);
    expect((await all(dataProvider, "contacts"))[0].sales_id).toBe(2);
    expect((await all(dataProvider, "contact_notes"))[0].sales_id).toBe(2);
    expect((await all(dataProvider, "deals"))[0].sales_id).toBe(2);
    // Deal notes keep pointing at the deleted salesperson
    expect((await all(dataProvider, "deal_notes"))[0].sales_id).toBe(1);
  });

  it("R-DEALS-58 deleting a salesperson without saying who receives their records is refused", async () => {
    const db = emptyDb({
      sales: [{ id: 1, first_name: "Leaver", last_name: "A", email: "a@example.com", administrator: false }],
      deals: [deal(1, { sales_id: 1 })],
    });
    const dataProvider = provider(db);

    await expect(dataProvider.delete("sales", { id: 1 } as any)).rejects.toThrow("Identity MUST be set in meta");

    expect(await all(dataProvider, "sales")).toHaveLength(1);
    expect((await all(dataProvider, "deals"))[0].sales_id).toBe(1);
  });

  it("R-DEALS-65 a deal note attachment gets its MIME type from the file and no attachment becomes an empty list", async () => {
    const db = emptyDb({ deals: [deal(1)] });
    const dataProvider = provider(db);
    const file = new File(["hello"], "report.pdf", { type: "application/pdf" });

    const withFile = await dataProvider.create("deal_notes", {
      data: {
        deal_id: 1,
        text: "with attachment",
        date: NOW,
        sales_id: 1,
        attachments: [
          { rawFile: file, title: "report.pdf", src: "blob:local/report" },
          { title: "typed.txt", src: "blob:local/typed", type: "text/plain" },
        ],
      },
    });
    const without = await dataProvider.create("deal_notes", {
      data: { deal_id: 1, text: "no attachment", date: NOW, sales_id: 1 },
    });

    const [pdf, typed] = withFile.data.attachments as any[];
    expect(pdf.type).toBe("application/pdf");
    expect(pdf.title).toBe("report.pdf");
    // Nothing is uploaded anywhere: the local source is stored as it came
    expect(pdf.src).toBe("blob:local/report");
    expect(typed.type).toBe("text/plain");
    expect(without.data.attachments).toEqual([]);
  });

  it("R-DEALS-65 deleting a deal note does not touch any attachment storage", async () => {
    const db = emptyDb({
      deals: [deal(1)],
      deal_notes: [
        {
          id: 1,
          deal_id: 1,
          text: "n",
          date: NOW,
          sales_id: 1,
          attachments: [{ title: "a.txt", src: "blob:local/a", type: "text/plain" }],
        },
      ],
    });
    const dataProvider = provider(db);

    const result = await dataProvider.delete("deal_notes", { id: 1 });

    // The provider only returns the removed note: there is no cleanup step to observe
    expect((result.data as any).attachments).toHaveLength(1);
    expect(await all(dataProvider, "deal_notes")).toHaveLength(0);
  });

  const activityFor = async (dataProvider: any, filter: Record<string, unknown> = {}) =>
    dataProvider.getList("activity_log", { filter, pagination: { page: 1, perPage: 1000 }, sort: { field: "date", order: "DESC" } });

  const minutes = (i: number) => new Date(Date.UTC(2030, 0, 1, 0, i)).toISOString();

  it("R-DEALS-69 the activity log keeps at most the 250 most recent entries", async () => {
    const deals = Array.from({ length: 300 }, (_, i) => deal(i + 1, { created_at: minutes(i) }));
    const dealNotes = Array.from({ length: 300 }, (_, i) => ({
      id: i + 1,
      deal_id: 1,
      text: `n${i}`,
      date: minutes(1000 + i),
      sales_id: 1,
    }));
    const dataProvider = provider(emptyDb({ deals, deal_notes: dealNotes }));

    const { data, total } = await activityFor(dataProvider);

    expect(total).toBe(250);
    expect(data).toHaveLength(250);
    // The 250 newest entries are all notes (they are the most recent): the deals are cut off
    expect(data.every((entry: any) => entry.type.toLowerCase().includes("note"))).toBe(true);
    expect(data[0].dealNote.text).toBe("n299");
  });

  it("R-DEALS-69 filtered by company, deal notes are found only through the 250 most recent deals of that company", async () => {
    const deals = [
      ...Array.from({ length: 251 }, (_, i) => deal(i + 1, { company_id: 1, created_at: minutes(i) })),
      deal(1000, { company_id: 2, created_at: minutes(0) }),
    ];
    const dealNotes = [
      // Oldest deal of company 1: not among the 250 most recent ones
      { id: 1, deal_id: 1, text: "of the oldest deal", date: minutes(2000), sales_id: 1 },
      { id: 2, deal_id: 251, text: "of a recent deal", date: minutes(2001), sales_id: 1 },
      { id: 3, deal_id: 1000, text: "of another company", date: minutes(2002), sales_id: 1 },
    ];
    const dataProvider = provider(
      emptyDb({ companies: [company(1), company(2)], deals, deal_notes: dealNotes }),
    );

    const { data } = await activityFor(dataProvider, { company_id: 1 });

    const noteTexts = data.filter((e: any) => e.dealNote).map((e: any) => e.dealNote.text);
    expect(noteTexts).toEqual(["of a recent deal"]);
  });

  it("R-DEALS-71 nb_deals goes up when a deal is created and down when it is deleted, but is not recalculated when the deal changes company", async () => {
    const db = emptyDb({ companies: [company(1), company(2)] });
    const dataProvider = provider(db);

    const first = await dataProvider.create("deals", { data: { ...deal(0), id: undefined, company_id: 1 } });
    await dataProvider.create("deals", { data: { ...deal(0), id: undefined, company_id: 1 } });
    const nbDeals = async (id: number) =>
      (await all(dataProvider, "companies")).find((c) => c.id === id).nb_deals;
    expect(await nbDeals(1)).toBe(2);

    await dataProvider.update("deals", {
      id: first.data.id,
      data: { company_id: 2 },
      previousData: first.data,
    });
    // The stored counters do not follow the move
    expect(await nbDeals(1)).toBe(2);
    expect(await nbDeals(2)).toBe(0);

    await dataProvider.delete("deals", { id: first.data.id });
    // The deleted deal is counted against its new company
    expect(await nbDeals(2)).toBe(-1);
    expect(await nbDeals(1)).toBe(2);
  });

  describe("R-DEALS-73 deal filters use the PostgREST syntax", () => {
    const db = () =>
      emptyDb({
        deals: [
          deal(1, { archived_at: null, categories: ["a"] }),
          deal(2, { archived_at: NOW, categories: ["b", "c"] }),
          deal(3, { archived_at: null, categories: ["c"] }),
        ],
      });
    const ids = (result: { data: { id: number }[] }) => result.data.map((d) => d.id);

    it("archived_at@is null lists the active deals", async () => {
      const result = await provider(db()).getList("deals", { ...page, filter: { "archived_at@is": null } });
      expect(ids(result)).toEqual([1, 3]);
    });

    it("archived_at@not.is null lists the archived deals", async () => {
      const result = await provider(db()).getList("deals", { ...page, filter: { "archived_at@not.is": null } });
      expect(ids(result)).toEqual([2]);
    });

    it("categories@ov lists the deals having any of the given categories", async () => {
      const result = await provider(db()).getList("deals", { ...page, filter: { "categories@ov": "{b,a}" } });
      expect(ids(result)).toEqual([1, 2]);
    });
  });
});
