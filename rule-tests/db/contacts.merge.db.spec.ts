import { createClient } from "@supabase/supabase-js";
import { test, expect } from "../support/fixtures";
import { env } from "../support/env";
import { mergeAs, ms } from "./merge-support";

// The contact merge at database level (rules R-CONTACTS-51 to 54; batch 3): the merge_contacts
// edge function the app calls, and the SQL function of the same name that the app does not
// use. They only need the Supabase URL and keys, so they judge any front end unchanged.

const AVATAR_WITH_SRC = { src: "https://avatars.example.invalid/a.png", title: "with src" };

test("R-CONTACTS-51 the winner's value prevails unless it is null, then the loser's is used; last_seen is the more recent of the two", async ({
  world,
}) => {
  const user = await world.createUser("merge51");
  const company = await world.createCompany(`${world.token} Co`, user.salesId);
  // Every merged column of the winner is null (or empty) ...
  const winner = await world.createContact(user.salesId, "Win", world.token, {
    gender: null,
    title: null,
    company_id: null,
    background: null,
    has_newsletter: null,
    first_seen: null,
    sales_id: null,
    linkedin_url: "",
    avatar: { title: "no src here" },
    last_seen: "2020-01-01T00:00:00.000Z",
  });
  // ... and the loser has a value for each.
  const loser = await world.createContact(user.salesId, "Lose", world.token, {
    gender: "male",
    title: "Boss",
    company_id: company,
    background: "loser background",
    has_newsletter: true,
    first_seen: "2019-03-04T00:00:00.000Z",
    sales_id: user.salesId,
    linkedin_url: "https://linkedin.example.invalid/loser",
    avatar: AVATAR_WITH_SRC,
    last_seen: "2024-06-01T00:00:00.000Z",
  });

  const response = await mergeAs(world, user, { loserId: loser, winnerId: winner });
  expect(response.status, await response.clone().text()).toBe(200);

  const merged = await world.getContact(winner);
  expect(merged).toMatchObject({
    first_name: "Win", // not null on the winner: it stays
    last_name: world.token,
    gender: "male",
    title: "Boss",
    company_id: company,
    background: "loser background",
    has_newsletter: true,
    sales_id: user.salesId,
    linkedin_url: "https://linkedin.example.invalid/loser", // the winner's was empty
    avatar: AVATAR_WITH_SRC, // the winner's avatar has no src
  });
  expect(ms(merged.first_seen)).toBe(ms("2019-03-04T00:00:00.000Z"));
  expect(ms(merged.last_seen)).toBe(ms("2024-06-01T00:00:00.000Z"));
});

test("R-CONTACTS-51 a winner that has values keeps them, even when the loser's are older or larger", async ({
  world,
}) => {
  const user = await world.createUser("merge51b");
  const other = await world.createUser("merge51c");
  const company = await world.createCompany(`${world.token} Co`, user.salesId);
  const otherCompany = await world.createCompany(`${world.token} Other`, user.salesId);
  const winnerAvatar = { src: "https://avatars.example.invalid/winner.png" };
  const winner = await world.createContact(user.salesId, "Win", world.token, {
    gender: "female",
    title: "Winner title",
    company_id: company,
    background: "winner background",
    has_newsletter: false, // false is not null: it stays
    first_seen: "2023-01-01T00:00:00.000Z",
    sales_id: user.salesId,
    linkedin_url: "https://linkedin.example.invalid/winner",
    avatar: winnerAvatar,
    last_seen: "2025-01-01T00:00:00.000Z",
  });
  const loser = await world.createContact(other.salesId, "Lose", world.token, {
    gender: "male",
    title: "Loser title",
    company_id: otherCompany,
    background: "loser background",
    has_newsletter: true,
    first_seen: "2010-01-01T00:00:00.000Z",
    linkedin_url: "https://linkedin.example.invalid/loser",
    avatar: AVATAR_WITH_SRC,
    last_seen: "2021-01-01T00:00:00.000Z",
  });

  const response = await mergeAs(world, user, { loserId: loser, winnerId: winner });
  expect(response.status, await response.clone().text()).toBe(200);

  const merged = await world.getContact(winner);
  expect(merged).toMatchObject({
    first_name: "Win",
    gender: "female",
    title: "Winner title",
    company_id: company,
    background: "winner background",
    has_newsletter: false,
    sales_id: user.salesId,
    linkedin_url: "https://linkedin.example.invalid/winner",
    avatar: winnerAvatar,
  });
  // first_seen is the winner's, not the oldest of the two (the SQL function differs: R-CONTACTS-54).
  expect(ms(merged.first_seen)).toBe(ms("2023-01-01T00:00:00.000Z"));
  expect(ms(merged.last_seen)).toBe(ms("2025-01-01T00:00:00.000Z"));
});

test("R-CONTACTS-52 emails and phones are united without duplicates (winner first, entries without a key dropped) and tags are united without repeats", async ({
  world,
}) => {
  const user = await world.createUser("merge52");
  const t1 = await world.createTag("one");
  const t2 = await world.createTag("two");
  const t3 = await world.createTag("three");
  const winner = await world.createContact(user.salesId, "Win", world.token, {
    avatar: AVATAR_WITH_SRC,
    email_jsonb: [
      { email: "a@example.invalid", type: "Work" },
      { email: "", type: "Home" }, // no key: dropped
    ],
    phone_jsonb: [{ number: "111", type: "Work" }, { type: "Home" }],
    tags: [t1, t2],
  });
  const loser = await world.createContact(user.salesId, "Lose", world.token, {
    avatar: AVATAR_WITH_SRC,
    email_jsonb: [
      { email: "a@example.invalid", type: "Home" }, // same address: the winner's entry stays
      { email: "b@example.invalid", type: "Other" },
    ],
    phone_jsonb: [
      { number: "111", type: "Home" },
      { number: "222", type: "Mobile" },
      { number: "", type: "Other" },
    ],
    tags: [t2, t3],
  });

  const response = await mergeAs(world, user, { loserId: loser, winnerId: winner });
  expect(response.status, await response.clone().text()).toBe(200);

  const merged = await world.getContact(winner);
  expect(merged.email_jsonb).toEqual([
    { email: "a@example.invalid", type: "Work" },
    { email: "b@example.invalid", type: "Other" },
  ]);
  expect(merged.phone_jsonb).toEqual([
    { number: "111", type: "Work" },
    { number: "222", type: "Mobile" },
  ]);
  expect((merged.tags as unknown[]).map(Number).sort((a, b) => a - b)).toEqual(
    [t1, t2, t3].sort((a, b) => a - b),
  );
});

test("R-CONTACTS-53 the edge function needs a signed-in user, answers 400 for a missing id, 405 for a method other than POST and 500 with the message when the merge fails", async ({
  world,
}) => {
  const user = await world.createUser("merge53");
  const winner = await world.createContact(user.salesId, "Win", world.token);
  const loser = await world.createContact(user.salesId, "Lose", world.token);
  const url = `${env.supabaseUrl}/functions/v1/merge_contacts`;
  const body = JSON.stringify({ loserId: loser, winnerId: winner });
  const headers = { "Content-Type": "application/json", apikey: env.anonKey };

  // No token, and the public (anon) key as token: both are refused.
  const anonymous = await fetch(url, { method: "POST", headers, body });
  expect(anonymous.status).toBe(401);
  const withAnonKey = await fetch(url, {
    method: "POST",
    headers: { ...headers, Authorization: `Bearer ${env.anonKey}` },
    body,
  });
  expect(withAnonKey.status).toBe(401);

  expect((await mergeAs(world, user, { winnerId: winner })).status).toBe(400);
  expect((await mergeAs(world, user, { loserId: loser })).status).toBe(400);
  expect((await mergeAs(world, user, {}, "GET")).status).toBe(405);

  const failed = await mergeAs(world, user, { loserId: loser, winnerId: 2147483000 });
  expect(failed.status).toBe(500);
  expect(JSON.stringify(await failed.json())).toContain("Failed to merge contacts");

  // None of the refused calls changed anything.
  const left = await world.admin.from("contacts").select("id").in("id", [winner, loser]);
  expect(left.data).toHaveLength(2);
});

// The rule also says the queries run with the authenticated role and the user's sub, so RLS
// applies. The policies of contacts, tasks, notes and deals are all "using (true)" for
// authenticated, so a merge that ignored RLS would give the same visible result: that part of
// the rule is not observable from outside and is not asserted.

test("R-CONTACTS-54 the SQL function merge_contacts is still callable by RPC and differs from the edge function: oldest first_seen, avatar and linkedin_url by COALESCE, emails in jsonb key order", async ({
  world,
}) => {
  const user = await world.createUser("merge54");
  const t1 = await world.createTag("one");
  const t2 = await world.createTag("two");
  const longEmail = "zzzzzzzzzzzz-long-address@example.invalid";
  const make = async (label: string) => {
    const winner = await world.createContact(user.salesId, `Win${label}`, world.token, {
      first_seen: "2023-01-01T00:00:00.000Z",
      linkedin_url: "",
      avatar: { title: "no src here" },
      email_jsonb: [
        { email: longEmail, type: "Work" },
        { email: "b@example.invalid", type: "Work" },
      ],
      tags: [t2],
    });
    const loser = await world.createContact(user.salesId, `Lose${label}`, world.token, {
      first_seen: "2010-01-01T00:00:00.000Z",
      linkedin_url: "https://linkedin.example.invalid/loser",
      avatar: AVATAR_WITH_SRC,
      email_jsonb: [{ email: "c@example.invalid", type: "Home" }],
      tags: [t1, t2],
    });
    await world.createTask(loser, { text: `${world.token} moved by ${label}` });
    return { winner, loser };
  };
  const viaFunction = await make("edge");
  const viaSql = await make("sql");

  const client = await world.clientFor(user);
  const rpc = await client.rpc("merge_contacts", {
    loser_id: viaSql.loser,
    winner_id: viaSql.winner,
  });
  expect(rpc.error).toBeNull();
  expect(rpc.data).toBe(viaSql.winner);
  const response = await mergeAs(world, user, {
    loserId: viaFunction.loser,
    winnerId: viaFunction.winner,
  });
  expect(response.status, await response.clone().text()).toBe(200);

  // Same effect on tasks and the loser contact...
  expect((await world.tasksOfContact(viaSql.winner)).map((t) => t.text)).toEqual([
    `${world.token} moved by sql`,
  ]);
  expect((await world.admin.from("contacts").select("id").eq("id", viaSql.loser)).data).toEqual([]);

  const sql = await world.getContact(viaSql.winner);
  const edge = await world.getContact(viaFunction.winner);
  // ... but first_seen is the oldest of the two for SQL and the winner's for the edge function,
  expect(ms(sql.first_seen)).toBe(ms("2010-01-01T00:00:00.000Z"));
  expect(ms(edge.first_seen)).toBe(ms("2023-01-01T00:00:00.000Z"));
  // the winner's avatar without src and its empty linkedin_url are kept by SQL (COALESCE),
  expect(sql.avatar).toEqual({ title: "no src here" });
  expect(sql.linkedin_url).toBe("");
  // while the edge function takes the loser's,
  expect(edge.avatar).toEqual(AVATAR_WITH_SRC);
  expect(edge.linkedin_url).toBe("https://linkedin.example.invalid/loser");
  // and SQL rebuilds emails from a jsonb map, whose keys come back shortest first.
  expect(sql.email_jsonb.map((e: { email: string }) => e.email)).toEqual([
    "b@example.invalid",
    "c@example.invalid",
    longEmail,
  ]);
  expect(edge.email_jsonb.map((e: { email: string }) => e.email)).toEqual([
    longEmail,
    "b@example.invalid",
    "c@example.invalid",
  ]);
  // Tags are united without repeats in both (their order is not defined for SQL).
  expect((sql.tags as unknown[]).map(Number).sort((a, b) => a - b)).toEqual(
    [t1, t2].sort((a, b) => a - b),
  );
});

test("R-CONTACTS-54 the SQL function raises 'Contact not found' when one of the contacts is missing, also for the anon role, and changes nothing", async ({
  world,
}) => {
  const user = await world.createUser("merge54b");
  const loser = await world.createContact(user.salesId, "Lose", world.token);
  await world.createTask(loser, { text: "stays" });

  const client = await world.clientFor(user);
  const missing = await client.rpc("merge_contacts", { loser_id: loser, winner_id: 2147483000 });
  expect(missing.error?.message).toContain("Contact not found");

  // anon may call it (the grant is there) but row level security hides every contact from it.
  const anon = createClient(env.supabaseUrl, env.anonKey, { auth: { persistSession: false } });
  const winner = await world.createContact(user.salesId, "Win", world.token);
  const asAnon = await anon.rpc("merge_contacts", { loser_id: loser, winner_id: winner });
  expect(asAnon.error?.message).toContain("Contact not found");

  expect((await world.tasksOfContact(loser)).map((t) => t.text)).toEqual(["stays"]);
  const left = await world.admin.from("contacts").select("id").in("id", [winner, loser]);
  expect(left.data).toHaveLength(2);
});
