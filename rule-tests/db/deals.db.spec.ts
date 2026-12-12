import { randomBytes } from "node:crypto";
import { test, expect } from "../support/fixtures";
import { env } from "../support/env";
import type { World } from "../support/world";

// Database-level characterization of the deals module. Needs only the Supabase URL
// and keys, so it judges any front end unchanged. Every test creates its own users,
// companies and deals through the World fixture and removes them afterwards.

/** Letters only, so the text search treats it as a single word. */
const word = (prefix = "zq") =>
  prefix +
  Array.from(randomBytes(10))
    .map((b) => String.fromCharCode(97 + (b % 26)))
    .join("");

const setup = async (world: World, label = "owner") => {
  const user = await world.createUser(label);
  const companyId = await world.createCompany(`${world.token} Co`, user.salesId);
  return { user, companyId };
};

test("R-DEALS-03 the database requires a stage but accepts any text as a stage", async ({
  world,
}) => {
  const { user } = await setup(world);

  const arbitrary = await world.createDeal("arbitrary stage", {
    stage: "not-a-configured-stage",
    sales_id: user.salesId,
  });
  expect((await world.getDeal(arbitrary.id))?.stage).toBe("not-a-configured-stage");

  const missing = await world.admin
    .from("deals")
    .insert({ name: `${world.token} no stage` } as never)
    .select("id");
  expect(missing.error?.message).toMatch(/stage/i);
});

test("R-DEALS-19 deals have no last_seen column, so ordering them by it fails", async ({
  world,
}) => {
  const { user } = await setup(world);
  await world.createDeal("ordering", { sales_id: user.salesId });

  const ok = await world.admin.from("deals").select("id").order("created_at").limit(1);
  expect(ok.error).toBeNull();

  const bad = await world.admin.from("deals").select("id").order("last_seen").limit(1);
  expect(bad.error?.message).toMatch(/last_seen/);
});

test("R-DEALS-31 global search returns no archived deal and no note of an archived deal", async ({
  world,
}) => {
  const { user } = await setup(world);
  const dealWord = word();
  const noteWord = word();
  const deal = await world.createDeal(`${dealWord} live`, { sales_id: user.salesId });
  await world.admin
    .from("deal_notes")
    .insert({ deal_id: deal.id, text: `note ${noteWord}`, sales_id: user.salesId });
  const client = await world.clientFor(user);

  const search = async (query: string) => {
    const { data, error } = await client.rpc("global_search", {
      query,
      resources: ["deals", "deal_notes"],
    });
    expect(error).toBeNull();
    return (data ?? []) as { resource: string; deal_id: number }[];
  };

  expect((await search(dealWord)).map((r) => r.deal_id)).toContain(deal.id);
  expect((await search(noteWord)).map((r) => r.resource)).toContain("deal_notes");

  await world.admin
    .from("deals")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", deal.id);

  expect(await search(dealWord)).toEqual([]);
  expect(await search(noteWord)).toEqual([]);
});

test("R-DEALS-32 nb_deals in companies_summary counts every deal of the company, archived ones included", async ({
  world,
}) => {
  const { user, companyId } = await setup(world);
  await world.createDeal("live", { company_id: companyId, sales_id: user.salesId });
  await world.createDeal("archived", {
    company_id: companyId,
    sales_id: user.salesId,
    archived_at: new Date().toISOString(),
  });

  const { data } = await world.admin
    .from("companies_summary")
    .select("nb_deals")
    .eq("id", companyId)
    .single();
  expect(data?.nb_deals).toBe(2);
});

test("R-DEALS-33 the activity log still lists the creation of an archived deal", async ({
  world,
}) => {
  const { user, companyId } = await setup(world);
  const deal = await world.createDeal("archived", {
    company_id: companyId,
    sales_id: user.salesId,
    archived_at: new Date().toISOString(),
  });

  const { data } = await world.admin
    .from("activity_log")
    .select("id,type")
    .eq("id", `deal.${deal.id}.created`);
  expect(data).toEqual([{ id: `deal.${deal.id}.created`, type: "deal.created" }]);
});

test("R-DEALS-35 the database requires a deal name", async ({ world }) => {
  const missing = await world.admin
    .from("deals")
    .insert({ stage: "opportunity" } as never)
    .select("id");
  expect(missing.error?.message).toMatch(/name/i);
});

test("R-DEALS-37 company_id accepts null in the database", async ({ world }) => {
  const deal = await world.createDeal("no company", { company_id: null });
  expect((await world.getDeal(deal.id))?.company_id).toBeNull();
});

test("R-DEALS-39 amount is a nullable integer column", async ({ world }) => {
  const deal = await world.createDeal("no amount", { amount: null });
  expect((await world.getDeal(deal.id))?.amount).toBeNull();

  const fractional = await world.admin
    .from("deals")
    .insert({ name: `${world.token} fractional`, stage: "opportunity", amount: 10.5 })
    .select("id");
  expect(fractional.error?.message).toMatch(/bigint|integer/i);
});

test("R-DEALS-41 the database rejects expected closing dates outside 1900-01-01 to 2900-12-31 and accepts null", async ({
  world,
}) => {
  const insert = (date: string | null) =>
    world.admin
      .from("deals")
      .insert({
        name: `${world.token} ${date}`,
        stage: "opportunity",
        expected_closing_date: date,
      })
      .select("id");

  for (const date of ["1899-12-31", "2900-12-31", "1900-01-01"]) {
    const result = await insert(date);
    if (date === "1899-12-31") {
      expect(result.error?.message).toMatch(/deals_expected_closing_date_range/);
    } else {
      expect(result.error).toBeNull();
    }
  }
  expect((await insert("2901-01-01")).error?.message).toMatch(
    /deals_expected_closing_date_range/,
  );
  expect((await insert(null)).error).toBeNull();
});

test("R-DEALS-46 the database accepts categories that are not configured", async ({
  world,
}) => {
  const deal = await world.createDeal("odd category", {
    categories: ["not-configured", "other"],
  });
  expect((await world.getDeal(deal.id))?.categories).toEqual(["not-configured", "other"]);
});

test("R-DEALS-50 contact_ids has no foreign key: unknown contacts are accepted and deleted contacts stay in the array", async ({
  world,
}) => {
  const { user } = await setup(world);
  const contactId = await world.createContact(user.salesId, "Linked", world.token);
  const deal = await world.createDeal("linked", {
    contact_ids: [contactId, 987654321],
    sales_id: user.salesId,
  });
  expect((await world.getDeal(deal.id))?.contact_ids).toEqual([contactId, 987654321]);

  await world.admin.from("contacts").delete().eq("id", contactId);
  expect((await world.getDeal(deal.id))?.contact_ids).toEqual([contactId, 987654321]);
});

test("R-DEALS-51 deleting a company deletes its deals and deleting a deal deletes its notes", async ({
  world,
}) => {
  const { user, companyId } = await setup(world);
  const deal = await world.createDeal("cascade", {
    company_id: companyId,
    sales_id: user.salesId,
  });
  const standalone = await world.createDeal("standalone", { sales_id: user.salesId });
  await world.admin
    .from("deal_notes")
    .insert({ deal_id: deal.id, text: "n1", sales_id: user.salesId });
  await world.admin
    .from("deal_notes")
    .insert({ deal_id: standalone.id, text: "n2", sales_id: user.salesId });

  await world.admin.from("companies").delete().eq("id", companyId);
  expect(await world.getDeal(deal.id)).toBeNull();
  const orphanNotes = await world.admin.from("deal_notes").select("id").eq("deal_id", deal.id);
  expect(orphanNotes.data).toEqual([]);

  await world.admin.from("deals").delete().eq("id", standalone.id);
  const notes = await world.admin.from("deal_notes").select("id").eq("deal_id", standalone.id);
  expect(notes.data).toEqual([]);
});

/** Two deals: one holds the loser and another contact, the other holds winner and loser. */
const mergeScenario = async (world: World) => {
  const { user } = await setup(world);
  const winner = await world.createContact(user.salesId, "Win", world.token);
  const loser = await world.createContact(user.salesId, "Lose", world.token);
  const other = await world.createContact(user.salesId, "Other", world.token);
  const onlyLoser = await world.createDeal("only loser", {
    contact_ids: [loser, other],
    sales_id: user.salesId,
  });
  const both = await world.createDeal("both", {
    contact_ids: [winner, loser],
    sales_id: user.salesId,
  });
  const sorted = (ids: number[] | null | undefined) =>
    [...(ids ?? [])].map(Number).sort((x, y) => x - y);
  const expectDealsMerged = async () => {
    expect(sorted((await world.getDeal(onlyLoser.id))?.contact_ids)).toEqual(
      sorted([winner, other]),
    );
    expect(sorted((await world.getDeal(both.id))?.contact_ids)).toEqual([winner]);
  };
  return { user, winner, loser, other, onlyLoser, both, expectDealsMerged };
};

test("R-DEALS-52 merging two contacts with the merge_contacts SQL function replaces the loser by the winner in deals, without duplicates", async ({
  world,
}) => {
  const { user, winner, loser, expectDealsMerged } = await mergeScenario(world);
  const client = await world.clientFor(user);

  const { error } = await client.rpc("merge_contacts", {
    loser_id: loser,
    winner_id: winner,
  });
  expect(error).toBeNull();
  await expectDealsMerged();
});

// PARITY (known defect of the original): supabase/functions/merge_contacts/index.ts line 132
// (`deal.contact_ids.filter((id) => id !== loserId)`) never removes the loser, because
// node-postgres returns bigint[] elements as strings and the strict comparison against the
// numeric loserId is always true. The winner (a number) is then appended and the Set cannot
// dedupe it against its string twin. No other existing test in the repo covers this, so this
// test pins today's behavior and the migrated version must reproduce it.
test("R-DEALS-52 parity: merging two contacts through the merge_contacts Edge Function keeps the loser id in deals and appends the winner, duplicating it when already present", async ({
  world,
}) => {
  const { user, winner, loser, other, onlyLoser, both } = await mergeScenario(world);
  const client = await world.clientFor(user);
  const { data: session } = await client.auth.getSession();
  const response = await fetch(`${env.supabaseUrl}/functions/v1/merge_contacts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: env.anonKey,
      Authorization: `Bearer ${session.session!.access_token}`,
    },
    body: JSON.stringify({ loserId: loser, winnerId: winner }),
  });
  expect(response.ok).toBe(true);

  const ids = async (dealId: number) =>
    ((await world.getDeal(dealId))?.contact_ids ?? []).map(Number);
  expect(await ids(onlyLoser.id)).toEqual([loser, other, winner]);
  expect(await ids(both.id)).toEqual([winner, loser, winner]);
});

test("R-DEALS-54 a deal inserted without sales_id is assigned to the authenticated user's salesperson", async ({
  world,
}) => {
  const owner = await world.createUser("owner");
  const author = await world.createUser("author");
  const client = await world.clientFor(author);

  const { data, error } = await client
    .from("deals")
    .insert({ name: `${world.token} trigger`, stage: "opportunity", index: 0 })
    .select("*")
    .single();
  expect(error).toBeNull();
  expect(data?.sales_id).toBe(author.salesId);
  expect(data?.sales_id).not.toBe(owner.salesId);
});

test("R-DEALS-57 any authenticated user can read, update and delete deals and deal notes of someone else", async ({
  world,
}) => {
  const owner = await world.createUser("owner");
  const other = await world.createUser("other");
  const deal = await world.createDeal("shared", { sales_id: owner.salesId });
  const note = await world.admin
    .from("deal_notes")
    .insert({ deal_id: deal.id, text: "shared note", sales_id: owner.salesId })
    .select("id")
    .single();
  const client = await world.clientFor(other);

  const read = await client.from("deals").select("id").eq("id", deal.id);
  expect(read.data).toEqual([{ id: deal.id }]);

  const update = await client.from("deals").update({ amount: 77 }).eq("id", deal.id).select("amount");
  expect(update.data).toEqual([{ amount: 77 }]);

  const noteUpdate = await client
    .from("deal_notes")
    .update({ text: "edited" })
    .eq("id", note.data!.id)
    .select("text");
  expect(noteUpdate.data).toEqual([{ text: "edited" }]);

  const created = await client
    .from("deal_notes")
    .insert({ deal_id: deal.id, text: "by other", sales_id: owner.salesId })
    .select("id");
  expect(created.error).toBeNull();

  const noteDelete = await client.from("deal_notes").delete().eq("id", note.data!.id).select("id");
  expect(noteDelete.data).toEqual([{ id: note.data!.id }]);

  const del = await client.from("deals").delete().eq("id", deal.id).select("id");
  expect(del.data).toEqual([{ id: deal.id }]);
});

test("R-DEALS-66 creating a deal adds a deal.created entry to the activity log with its date, company and owner", async ({
  world,
}) => {
  const { user, companyId } = await setup(world);
  const deal = await world.createDeal("logged", {
    company_id: companyId,
    sales_id: user.salesId,
  });

  const { data } = await world.admin
    .from("activity_log")
    .select("id,type,date,company_id,sales_id")
    .eq("id", `deal.${deal.id}.created`)
    .single();
  expect(data?.type).toBe("deal.created");
  expect(new Date(data!.date).toISOString()).toBe(new Date(deal.created_at).toISOString());
  expect(data?.company_id).toBe(companyId);
  expect(data?.sales_id).toBe(user.salesId);
});

test("R-DEALS-67 every deal note adds a dealNote.created entry with the note date, the note's owner and the deal's company", async ({
  world,
}) => {
  const { user, companyId } = await setup(world);
  const noteAuthor = await world.createUser("author");
  const deal = await world.createDeal("noted", {
    company_id: companyId,
    sales_id: user.salesId,
  });
  const noteDate = "2026-03-04T10:00:00.000Z";
  const note = await world.admin
    .from("deal_notes")
    .insert({ deal_id: deal.id, text: "n", sales_id: noteAuthor.salesId, date: noteDate })
    .select("id")
    .single();

  const { data } = await world.admin
    .from("activity_log")
    .select("id,type,date,company_id,sales_id")
    .eq("id", `dealNote.${note.data!.id}.created`)
    .single();
  expect(data?.type).toBe("dealNote.created");
  expect(new Date(data!.date).toISOString()).toBe(noteDate);
  expect(data?.sales_id).toBe(noteAuthor.salesId);
  expect(data?.company_id).toBe(companyId);
});

test("R-DEALS-68 stage changes, edits and archiving of a deal add no entry to the activity log", async ({
  world,
}) => {
  const { user, companyId } = await setup(world);
  const deal = await world.createDeal("quiet", {
    company_id: companyId,
    sales_id: user.salesId,
  });
  const entries = async () =>
    (
      await world.admin
        .from("activity_log")
        .select("id")
        .eq("company_id", companyId)
        .like("type", "deal%")
        .order("id")
    ).data;
  const before = await entries();
  expect(before).toEqual([{ id: `deal.${deal.id}.created` }]);

  await world.admin.from("deals").update({ stage: "won" }).eq("id", deal.id);
  await world.admin.from("deals").update({ name: `${world.token} renamed`, amount: 5 }).eq("id", deal.id);
  await world.admin
    .from("deals")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", deal.id);

  expect(await entries()).toEqual(before);
});

test("R-DEALS-70 nb_deals in companies_summary is calculated by the view and follows a deal that changes company", async ({
  world,
}) => {
  const { user, companyId } = await setup(world);
  const otherCompany = await world.createCompany(`${world.token} Other`, user.salesId);
  const deal = await world.createDeal("moving", { company_id: companyId, sales_id: user.salesId });
  await world.createDeal("second", { company_id: companyId, sales_id: user.salesId });
  const count = async (id: number) =>
    (await world.admin.from("companies_summary").select("nb_deals").eq("id", id).single()).data
      ?.nb_deals;

  expect(await count(companyId)).toBe(2);
  expect(await count(otherCompany)).toBe(0);

  await world.admin.from("deals").update({ company_id: otherCompany }).eq("id", deal.id);
  expect(await count(companyId)).toBe(1);
  expect(await count(otherCompany)).toBe(1);
});

test("R-DEALS-72 created_at and updated_at default to now and updated_at is not renewed when a deal is edited", async ({
  world,
}) => {
  const before = Date.now();
  const deal = await world.createDeal("timestamps");
  expect(Math.abs(new Date(deal.created_at).getTime() - before)).toBeLessThan(60_000);
  expect(Math.abs(new Date(deal.updated_at).getTime() - before)).toBeLessThan(60_000);

  await new Promise((resolve) => setTimeout(resolve, 1100));
  await world.admin.from("deals").update({ amount: 1234 }).eq("id", deal.id);
  const after = await world.getDeal(deal.id);
  expect(after?.amount).toBe(1234);
  expect(after?.updated_at).toBe(deal.updated_at);
});

test("R-DEALS-87 the database accepts a stage that is not configured, such as the MCP example 'won-deal'", async ({
  world,
}) => {
  const { user } = await setup(world);
  const deal = await world.createDeal("mcp example", { sales_id: user.salesId });
  const client = await world.clientFor(user);

  const { data, error } = await client
    .from("deals")
    .update({ stage: "won-deal" })
    .eq("id", deal.id)
    .select("stage");
  expect(error).toBeNull();
  expect(data).toEqual([{ stage: "won-deal" }]);
});

test("R-DEALS-88 deleting a deal does not renumber the index of the other deals of its stage", async ({
  world,
}) => {
  const { user } = await setup(world);
  const deals = await world.createDeals(
    [0, 1, 2].map((index) => ({
      name: `${world.token} d${index}`,
      stage: "opportunity",
      index,
      sales_id: user.salesId,
    })),
  );
  const client = await world.clientFor(user);
  await client.from("deals").delete().eq("id", deals[1].id);

  const left = await world.admin
    .from("deals")
    .select("index")
    .in("id", [deals[0].id, deals[2].id])
    .order("id");
  expect(left.data).toEqual([{ index: 0 }, { index: 2 }]);
});
