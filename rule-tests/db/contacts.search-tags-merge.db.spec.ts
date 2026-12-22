import { test, expect } from "../support/fixtures";
import { env } from "../support/env";
import type { TestUser, World } from "../support/world";

// Database and edge function characterization of the contacts module (rules R-CONTACTS-27,
// 37 and 50; batch 2). Needs only the Supabase URL and keys, so it judges any front end
// unchanged. Every test creates its own users and contacts through the World fixture and
// removes them.

/** Calls the merge_contacts edge function as the given user. */
const mergeAs = async (world: World, user: TestUser, body: unknown) => {
  const client = await world.clientFor(user);
  const { data: session } = await client.auth.getSession();
  return fetch(`${env.supabaseUrl}/functions/v1/merge_contacts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: env.anonKey,
      Authorization: `Bearer ${session.session!.access_token}`,
    },
    body: JSON.stringify(body),
  });
};

test("R-CONTACTS-27 global search ignores accents and case, splits on punctuation, needs every word as a prefix and ranks names above other fields", async ({
  world,
}) => {
  const user = await world.createUser("search");
  const client = await world.clientFor(user);
  const key = `zq${world.token.slice(2, 10)}`;
  const byName = await world.createContact(user.salesId, `Hélène ${key}`, world.token);
  const byBackground = await world.createContact(user.salesId, "Plain", world.token, {
    background: `met ${key} helene at a fair`,
  });
  const byEmail = await world.createContact(user.salesId, "Mailer", world.token, {
    email_jsonb: [{ email: `dupont.${key}@acme-corp.example`, type: "Work" }],
    phone_jsonb: [{ number: `+34 600 ${key}`, type: "Home" }],
  });

  const search = async (query: string) => {
    const { data, error } = await client.rpc("global_search", {
      query,
      resources: ["contacts"],
      max_results: 50,
    });
    expect(error).toBeNull();
    return (data as { record_id: number }[]).map((r) => Number(r.record_id));
  };

  // Accents and case are ignored, in the document and in the query.
  expect(await search(`HELENE ${key}`)).toContain(byName);
  expect(await search(`hel ${key.slice(0, 5)}`)).toContain(byName);
  // Every word must match.
  expect(await search(`${key} nonexistentword`)).toEqual([]);
  // Emails split on punctuation, so any fragment (or prefix of it) finds the contact.
  expect(await search(`acme dup`)).toContain(byEmail);
  expect(await search(`corp.example`)).toContain(byEmail);
  // Phones are searchable too.
  expect(await search(`600 ${key}`)).toContain(byEmail);

  // The name weighs more than the background: the contact named like the query comes first.
  const ranked = await search(`helene ${key}`);
  expect(ranked).toContain(byName);
  expect(ranked).toContain(byBackground);
  expect(ranked.indexOf(byBackground)).toBeGreaterThan(ranked.indexOf(byName));
});

test("R-CONTACTS-27 global search returns at most 200 results per resource", async ({ world }) => {
  const user = await world.createUser("cap");
  const client = await world.clientFor(user);
  const key = `cap${world.token.slice(2, 10)}`;
  const now = new Date().toISOString();
  const rows = Array.from({ length: 205 }, (_, i) => ({
    first_name: `${key}${i}`,
    last_name: world.token,
    sales_id: user.salesId,
    first_seen: now,
    last_seen: now,
  }));
  const { error: insertError } = await world.admin.from("contacts").insert(rows);
  expect(insertError).toBeNull();

  const { data, error } = await client.rpc("global_search", {
    query: key,
    resources: ["contacts"],
    max_results: 1000,
  });
  expect(error).toBeNull();
  expect(data).toHaveLength(200);
});

test("R-CONTACTS-37 deleting a tag removes it from the tags array of every contact that had it and touches nothing else", async ({
  world,
}) => {
  const user = await world.createUser("tagger");
  const tags = await world.admin
    .from("tags")
    .insert([
      { name: `${world.token} doomed`, color: "#aaaaaa" },
      { name: `${world.token} kept`, color: "#bbbbbb" },
    ])
    .select("id,name");
  expect(tags.error).toBeNull();
  const doomed = tags.data!.find((t) => t.name.endsWith("doomed"))!.id as number;
  const kept = tags.data!.find((t) => t.name.endsWith("kept"))!.id as number;

  try {
    const both = await world.createContact(user.salesId, "Both", world.token, {
      tags: [doomed, kept],
      title: "Boss",
    });
    const onlyDoomed = await world.createContact(user.salesId, "Only", world.token, {
      tags: [doomed],
    });
    const other = await world.createContact(user.salesId, "Other", world.token, { tags: [kept] });
    const before = await world.getContact(both);

    const del = await world.admin.from("tags").delete().eq("id", doomed);
    expect(del.error).toBeNull();

    const after = await world.getContact(both);
    expect(after.tags.map(Number)).toEqual([kept]);
    expect(after.title).toBe("Boss");
    expect(after.first_name).toBe(before.first_name);
    expect(after.last_seen).toBe(before.last_seen);
    expect((await world.getContact(onlyDoomed)).tags).toEqual([]);
    expect((await world.getContact(other)).tags.map(Number)).toEqual([kept]);
  } finally {
    await world.admin.from("tags").delete().in("id", [doomed, kept]);
  }
});

test("R-CONTACTS-50 merging through the merge_contacts edge function moves tasks and notes, merges the data into the winner and deletes the loser", async ({
  world,
}) => {
  const user = await world.createUser("merge");
  const company = await world.createCompany(`${world.token} Co`, user.salesId);
  const winner = await world.createContact(user.salesId, "Win", world.token, {
    email_jsonb: [{ email: "shared@example.invalid", type: "Work" }],
    last_seen: "2020-01-01T00:00:00.000Z",
  });
  const loser = await world.createContact(user.salesId, "Lose", world.token, {
    company_id: company,
    email_jsonb: [
      { email: "shared@example.invalid", type: "Home" },
      { email: "extra@example.invalid", type: "Other" },
    ],
    phone_jsonb: [{ number: "+34111", type: "Work" }],
    last_seen: "2024-06-01T00:00:00.000Z",
  });
  await world.createTask(loser, { text: "loser task" });
  await world.admin
    .from("contact_notes")
    .insert({ contact_id: loser, text: `${world.token} loser note`, sales_id: user.salesId });

  const response = await mergeAs(world, user, { loserId: loser, winnerId: winner });
  expect(response.status, await response.clone().text()).toBe(200);
  expect(await response.json()).toEqual({ success: true, winnerId: winner });

  expect((await world.tasksOfContact(winner)).map((t) => t.text)).toEqual(["loser task"]);
  const notes = await world.admin.from("contact_notes").select("text").eq("contact_id", winner);
  expect(notes.data?.map((n) => n.text)).toEqual([`${world.token} loser note`]);

  const merged = await world.getContact(winner);
  // Emails are deduplicated by address (the winner's entry stays), phones are added.
  expect(merged.email_jsonb).toEqual([
    { email: "shared@example.invalid", type: "Work" },
    { email: "extra@example.invalid", type: "Other" },
  ]);
  expect(merged.phone_jsonb).toEqual([{ number: "+34111", type: "Work" }]);
  expect(merged.company_id).toBe(company);
  const gone = await world.admin.from("contacts").select("id").eq("id", loser);
  expect(gone.data).toEqual([]);
});

test("R-CONTACTS-50 the merge asks for both ids and leaves everything untouched when it fails", async ({
  world,
}) => {
  const user = await world.createUser("mergefail");
  const winner = await world.createContact(user.salesId, "Win", world.token);
  const loser = await world.createContact(user.salesId, "Lose", world.token);
  await world.createTask(loser, { text: "stays with loser" });

  const missing = await mergeAs(world, user, { loserId: loser });
  expect(missing.status).toBe(400);

  // A winner that does not exist makes the transaction fail: nothing changes.
  const failed = await mergeAs(world, user, { loserId: loser, winnerId: 2147483000 });
  expect(failed.status).toBe(500);
  expect((await world.tasksOfContact(loser)).map((t) => t.text)).toEqual(["stays with loser"]);
  expect((await world.tasksOfContact(winner)).length).toBe(0);
  const still = await world.admin.from("contacts").select("id").eq("id", loser);
  expect(still.data).toHaveLength(1);
});

// SUSPECTED DEFECT (R-CONTACTS-50): index.ts only checks that both ids are present. With
// loserId == winnerId the function succeeds and then deletes the contact. The UI avoids it by
// excluding the current contact from the candidates. This test pins today's behavior.
test("R-CONTACTS-50 (suspected defect) merging a contact with itself succeeds and deletes the contact", async ({
  world,
}) => {
  const user = await world.createUser("selfmerge");
  const id = await world.createContact(user.salesId, "Self", world.token);
  await world.createTask(id, { text: "doomed task" });

  const response = await mergeAs(world, user, { loserId: id, winnerId: id });
  expect(response.status, await response.clone().text()).toBe(200);

  const gone = await world.admin.from("contacts").select("id").eq("id", id);
  expect(gone.data).toEqual([]);
  expect(await world.tasksOfContact(id)).toEqual([]);
});
