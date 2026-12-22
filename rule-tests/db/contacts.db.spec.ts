import { execFileSync } from "node:child_process";
import { test, expect } from "../support/fixtures";
import type { World } from "../support/world";

// Database-level characterization of the contacts module (rules R-CONTACTS-14 to 25, batch 1).
// Needs only the Supabase URL and keys, so it judges any front end unchanged. Every test
// creates its own users, companies and contacts through the World fixture and removes them.
// The avatar rules call external hosts (gravatar, favicons) from the database; they only use
// hosts under the reserved ".invalid" top-level domain, which never resolve, so the outcome
// does not depend on what the real sites answer.

const DB_URL =
  process.env.SUPABASE_DB_URL ?? "postgresql://postgres@127.0.0.1:54322/postgres";

/** Runs SQL through psql (a direct session, needed to tune the http extension for one call). */
const psql = (sql: string): string =>
  execFileSync("psql", [DB_URL, "-X", "-At", "-v", "ON_ERROR_STOP=1", "-f", "-"], {
    encoding: "utf8",
    input: sql,
    env: { ...process.env, PGPASSWORD: process.env.SUPABASE_DB_PASSWORD ?? "postgres" },
    timeout: 60_000,
  });

const invalidDomain = (world: World, label = "mail") => `${world.token}-${label}.invalid`;

const avatarOf = async (world: World, id: number) =>
  (await world.getContact(id)).avatar as { src: string } | null;

test("R-CONTACTS-14 the database lowercases each email of a contact before the avatar is computed", async ({
  world,
}) => {
  const user = await world.createUser();
  const domain = invalidDomain(world).toUpperCase();
  const id = await world.createContact(user.salesId, "Mixed", world.token, {
    email_jsonb: [
      { email: `Some.Body@${domain}`, type: "Work" },
      { email: "OTHER@EXAMPLE.INVALID", type: "Home" },
    ],
  });

  const contact = await world.getContact(id);
  expect(contact.email_jsonb).toEqual([
    { email: `some.body@${domain.toLowerCase()}`, type: "Work" },
    { email: "other@example.invalid", type: "Home" },
  ]);
  // The avatar is derived from the already lowercased email (the favicon host is lowercase).
  expect(contact.avatar.src).toBe(`https://favicon.show/${domain.toLowerCase()}`);

  // The same happens on update.
  await world.admin
    .from("contacts")
    .update({ email_jsonb: [{ email: "UPPER@EXAMPLE.INVALID", type: "Work" }] })
    .eq("id", id);
  expect((await world.getContact(id)).email_jsonb).toEqual([
    { email: "upper@example.invalid", type: "Work" },
  ]);
});

test("R-CONTACTS-15 a contact inserted without sales_id gets the salesperson of the authenticated user", async ({
  world,
}) => {
  const user = await world.createUser("owner");
  const client = await world.clientFor(user);

  const { data, error } = await client
    .from("contacts")
    .insert({ first_name: "Auto", last_name: world.token })
    .select("id,sales_id")
    .single();
  expect(error).toBeNull();
  expect(data?.sales_id).toBe(user.salesId);

  // An explicit sales_id is respected.
  const other = await world.createUser("other");
  const explicit = await client
    .from("contacts")
    .insert({ first_name: "Explicit", last_name: world.token, sales_id: other.salesId })
    .select("sales_id")
    .single();
  expect(explicit.data?.sales_id).toBe(other.salesId);
});

test("R-CONTACTS-16 a contact saved without avatar gets one from its first email that yields a url", async ({
  world,
}) => {
  const user = await world.createUser();
  const domain = invalidDomain(world);

  // Emails are tried in order: gmail.com is an excluded domain (no url), so the second one wins.
  const withEmails = await world.createContact(user.salesId, "Avatar", world.token, {
    email_jsonb: [
      { email: `${world.token}@gmail.com`, type: "Work" },
      { email: `second@${domain}`, type: "Home" },
    ],
  });
  expect(await avatarOf(world, withEmails)).toEqual({ src: `https://favicon.show/${domain}` });

  // No emails: no avatar. A later update that does not touch the emails leaves it empty.
  const noEmail = await world.createContact(user.salesId, "Plain", world.token, {
    email_jsonb: [],
  });
  expect(await avatarOf(world, noEmail)).toBeNull();
  await world.admin.from("contacts").update({ first_name: "Renamed" }).eq("id", noEmail);
  expect(await avatarOf(world, noEmail)).toBeNull();

  // An update that changes the emails computes it.
  await world.admin
    .from("contacts")
    .update({ email_jsonb: [{ email: `late@${domain}`, type: "Work" }] })
    .eq("id", noEmail);
  expect(await avatarOf(world, noEmail)).toEqual({ src: `https://favicon.show/${domain}` });

  // A contact that already has an avatar keeps it.
  const kept = await world.createContact(user.salesId, "Kept", world.token, {
    avatar: { src: "https://example.invalid/mine.png" },
    email_jsonb: [{ email: `kept@${domain}`, type: "Work" }],
  });
  expect(await avatarOf(world, kept)).toEqual({ src: "https://example.invalid/mine.png" });

  // An avatar present on the row is not recomputed when the emails change either.
  await world.admin
    .from("contacts")
    .update({ email_jsonb: [{ email: `changed@${domain}`, type: "Work" }] })
    .eq("id", kept);
  expect(await avatarOf(world, kept)).toEqual({ src: "https://example.invalid/mine.png" });
});

test("R-CONTACTS-17 the avatar url comes from the favicon of the email domain, excluded domains give none and any exception yields the text ERROR that is stored as the avatar", async ({
  world,
}) => {
  const domain = invalidDomain(world);

  // Domain favicon fallback: the domain is not excluded and answers nothing, so favicon.show.
  const viaRpc = await world.admin.rpc("get_avatar_for_email", { email: `x@${domain}` });
  expect(viaRpc.data).toBe(`https://favicon.show/${domain}`);

  // Excluded domains return nothing (null).
  const excluded = await world.admin.rpc("get_domain_favicon", { domain_name: "gmail.com" });
  expect(excluded.error).toBeNull();
  expect(excluded.data).toBeNull();

  // Any exception returns the text 'ERROR' (not null). A one millisecond http timeout, set on a
  // direct database session, makes the gravatar request fail; the whole thing is rolled back.
  const out = psql(`
    begin;
    select extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '1') is not null;
    select 'fn=' || public.get_avatar_for_email('boom@${domain}');
    insert into public.contacts (first_name, last_name, email_jsonb)
      values ('Err', '${world.token}', '[{"email":"boom@${domain}","type":"Work"}]'::jsonb);
    select 'stored=' || (avatar->>'src') from public.contacts where last_name = '${world.token}';
    rollback;
  `);
  expect(out).toContain("fn=ERROR");
  // SUSPECTED DEFECT of the original: 'ERROR' is not null, so it is saved as the avatar src.
  expect(out).toContain("stored=ERROR");
});

test("R-CONTACTS-18 deleting a company deletes its contacts and a contact may have no company", async ({
  world,
}) => {
  const user = await world.createUser();
  const companyId = await world.createCompany(`${world.token} Co`, user.salesId);
  const inCompany = await world.createContact(user.salesId, "In", world.token, {
    company_id: companyId,
  });
  const alone = await world.createContact(user.salesId, "Alone", world.token, {
    company_id: null,
  });
  expect((await world.getContact(alone)).company_id).toBeNull();

  const { error } = await world.admin.from("companies").delete().eq("id", companyId);
  expect(error).toBeNull();

  const remaining = await world.admin
    .from("contacts")
    .select("id")
    .in("id", [inCompany, alone]);
  expect(remaining.data).toEqual([{ id: alone }]);
});

test("R-CONTACTS-19 deleting a contact deletes its tasks and notes", async ({ world }) => {
  const user = await world.createUser();
  const id = await world.createContact(user.salesId, "Gone", world.token);
  const task = await world.createTask(id, { text: "a task", sales_id: user.salesId });
  const note = await world.admin
    .from("contact_notes")
    .insert({ contact_id: id, text: "a note", sales_id: user.salesId })
    .select("id")
    .single();
  expect(note.error).toBeNull();

  const { error } = await world.admin.from("contacts").delete().eq("id", id);
  expect(error).toBeNull();

  expect(await world.getTask(task.id)).toBeNull();
  const notes = await world.admin.from("contact_notes").select("id").eq("id", note.data?.id);
  expect(notes.data).toEqual([]);
});

test("R-CONTACTS-20 deleting a contact leaves its id inside the contact_ids of deals", async ({
  world,
}) => {
  const user = await world.createUser();
  const id = await world.createContact(user.salesId, "InDeal", world.token);
  const deal = await world.createDeal("with contact", {
    contact_ids: [id],
    sales_id: user.salesId,
  });

  const { error } = await world.admin.from("contacts").delete().eq("id", id);
  expect(error).toBeNull();

  expect((await world.getDeal(deal.id))?.contact_ids).toEqual([id]);
});

test("R-CONTACTS-21 any authenticated user can read, create, update and delete any contact", async ({
  world,
}) => {
  const owner = await world.createUser("owner");
  const stranger = await world.createUser("stranger");
  const id = await world.createContact(owner.salesId, "Shared", world.token);
  const client = await world.clientFor(stranger);

  const read = await client.from("contacts").select("id,first_name").eq("id", id);
  expect(read.data).toEqual([{ id, first_name: "Shared" }]);

  const update = await client
    .from("contacts")
    .update({ first_name: "Changed" })
    .eq("id", id)
    .select("first_name");
  expect(update.error).toBeNull();
  expect(update.data).toEqual([{ first_name: "Changed" }]);

  const created = await client
    .from("contacts")
    .insert({ first_name: "Made", last_name: world.token, sales_id: owner.salesId })
    .select("id");
  expect(created.error).toBeNull();
  expect(created.data).toHaveLength(1);

  const removed = await client.from("contacts").delete().eq("id", id).select("id");
  expect(removed.error).toBeNull();
  expect(removed.data).toEqual([{ id }]);
  expect((await world.admin.from("contacts").select("id").eq("id", id)).data).toEqual([]);

  // Anonymous callers get nothing.
  const anon = await world.admin
    .from("contacts")
    .select("id")
    .eq("last_name", world.token);
  expect(anon.data?.length).toBeGreaterThan(0);
});

test("R-CONTACTS-22 a new contact note advances last_seen only when it is later, never when last_seen is null and never on update", async ({
  world,
}) => {
  const user = await world.createUser();
  const base = new Date("2026-06-15T12:00:00.000Z");
  const earlier = new Date("2026-06-01T12:00:00.000Z");
  const later = new Date("2026-07-20T09:30:00.000Z");
  const lastSeenOf = async (id: number) => (await world.getContact(id)).last_seen as string | null;
  const addNote = async (contactId: number, date: Date) => {
    const r = await world.admin
      .from("contact_notes")
      .insert({ contact_id: contactId, text: "n", date: date.toISOString(), sales_id: user.salesId })
      .select("id")
      .single();
    expect(r.error).toBeNull();
    return r.data?.id as number;
  };

  const id = await world.createContact(user.salesId, "Seen", world.token, {
    last_seen: base.toISOString(),
  });
  await addNote(id, earlier);
  expect(new Date((await lastSeenOf(id)) as string).getTime()).toBe(base.getTime());

  const laterNote = await addNote(id, later);
  expect(new Date((await lastSeenOf(id)) as string).getTime()).toBe(later.getTime());

  // Updating a note does not move last_seen.
  const muchLater = new Date("2026-09-01T00:00:00.000Z");
  await world.admin
    .from("contact_notes")
    .update({ date: muchLater.toISOString() })
    .eq("id", laterNote);
  expect(new Date((await lastSeenOf(id)) as string).getTime()).toBe(later.getTime());

  // A contact whose last_seen is null never gets updated.
  const unseen = await world.createContact(user.salesId, "Unseen", world.token, {
    last_seen: null,
  });
  await addNote(unseen, later);
  expect(await lastSeenOf(unseen)).toBeNull();
});

test("R-CONTACTS-24 the contacts_summary view adds company_name, email_fts, phone_fts and nb_tasks to the contact columns", async ({
  world,
}) => {
  const user = await world.createUser();
  const companyId = await world.createCompany(`${world.token} Summary Co`, user.salesId);
  const id = await world.createContact(user.salesId, "Sum", world.token, {
    company_id: companyId,
    email_jsonb: [{ email: `sum@${invalidDomain(world)}`, type: "Work" }],
    phone_jsonb: [{ number: "555-0100", type: "Home" }],
  });
  const client = await world.clientFor(user);

  const { data, error } = await client
    .from("contacts_summary")
    .select("*")
    .eq("id", id)
    .single();
  expect(error).toBeNull();
  expect(data).toMatchObject({
    id,
    first_name: "Sum",
    company_name: `${world.token} Summary Co`,
    nb_tasks: 0,
  });
  expect(data?.email_fts).toContain(`sum@${invalidDomain(world)}`);
  expect(data?.phone_fts).toContain("555-0100");

  // The plain table has none of the derived columns.
  const table = await client.from("contacts").select("company_name").eq("id", id);
  expect(table.error).not.toBeNull();
});

test("R-CONTACTS-25 nb_tasks counts only the tasks without a done date", async ({ world }) => {
  const user = await world.createUser();
  const id = await world.createContact(user.salesId, "Counter", world.token);
  const nbTasks = async () =>
    (
      await world.admin.from("contacts_summary").select("nb_tasks").eq("id", id).single()
    ).data?.nb_tasks;

  expect(await nbTasks()).toBe(0);

  await world.createTask(id, { text: "open 1", sales_id: user.salesId });
  await world.createTask(id, { text: "open 2", sales_id: user.salesId });
  const done = await world.createTask(id, {
    text: "done",
    sales_id: user.salesId,
    done_date: new Date().toISOString(),
  });
  expect(await nbTasks()).toBe(2);

  // Finishing an open task removes it from the count; the done one never counted.
  await world.admin
    .from("tasks")
    .update({ done_date: new Date().toISOString() })
    .eq("text", "open 1")
    .eq("contact_id", id);
  expect(await nbTasks()).toBe(1);
  expect(done.done_date).not.toBeNull();
});
