import { randomBytes } from "node:crypto";
import { test, expect } from "../support/fixtures";
import { env } from "../support/env";

// Database-level characterization of the tasks module. Needs only the Supabase
// URL and keys, so it judges any front end unchanged. Every test creates its own
// users, contacts and tasks through the World fixture and removes them afterwards.

/** Letters only, so the text search treats it as a single word. */
const word = (prefix = "zq") =>
  prefix +
  Array.from(randomBytes(10))
    .map((b) => String.fromCharCode(97 + (b % 26)))
    .join("");

test("R-TASKS-03 a task inserted without sales_id is assigned to the authenticated user's salesperson", async ({
  world,
}) => {
  const owner = await world.createUser("owner");
  const author = await world.createUser("author");
  const contactId = await world.createContact(owner.salesId, "Ada", world.token);

  const client = await world.clientFor(author);
  const { data, error } = await client
    .from("tasks")
    .insert({ contact_id: contactId, text: "no owner given" })
    .select("*")
    .single();

  expect(error).toBeNull();
  expect(data?.sales_id).toBe(author.salesId);
});

test("R-TASKS-04 a task created outside the UI does not touch the contact's last_seen", async ({
  world,
}) => {
  const user = await world.createUser("seen");
  const oldSeen = "2020-01-01T00:00:00.000Z";
  const contactId = await world.createContact(user.salesId, "Seen", world.token, {
    last_seen: oldSeen,
  });

  const client = await world.clientFor(user);
  const { error } = await client
    .from("tasks")
    .insert({ contact_id: contactId, text: "plain insert", type: "call" });
  expect(error).toBeNull();

  const contact = await world.getContact(contactId);
  expect(new Date(contact.last_seen).toISOString()).toBe(oldSeen);
});

test("R-TASKS-05 a task requires a contact and is deleted with its contact", async ({
  world,
}) => {
  const user = await world.createUser("cascade");
  const contactId = await world.createContact(user.salesId, "Casc", world.token);

  const orphan = await world.admin
    .from("tasks")
    .insert({ text: "no contact" } as never)
    .select("id");
  expect(orphan.error).not.toBeNull();
  expect(orphan.error?.message).toMatch(/contact_id|null value/i);

  const task = await world.createTask(contactId, { text: "dies with contact" });
  await world.admin.from("contacts").delete().eq("id", contactId);

  expect(await world.getTask(task.id)).toBeNull();
});

test("R-TASKS-16 nb_tasks in contacts_summary counts only pending tasks", async ({
  world,
}) => {
  const user = await world.createUser("count");
  const contactId = await world.createContact(user.salesId, "Count", world.token);
  const doneAt = new Date().toISOString();
  await world.createTask(contactId, { text: "pending 1" });
  await world.createTask(contactId, { text: "pending 2" });
  await world.createTask(contactId, { text: "done", done_date: doneAt });

  const client = await world.clientFor(user);
  const read = async () =>
    (
      await client
        .from("contacts_summary")
        .select("nb_tasks")
        .eq("id", contactId)
        .single()
    ).data?.nb_tasks;

  expect(Number(await read())).toBe(2);

  const pending = (await world.tasksOfContact(contactId)).find(
    (t) => t.text === "pending 1",
  )!;
  await world.admin
    .from("tasks")
    .update({ done_date: doneAt })
    .eq("id", pending.id);
  expect(Number(await read())).toBe(1);

  await world.admin.from("tasks").update({ done_date: null }).eq("id", pending.id);
  expect(Number(await read())).toBe(2);
});

test("R-TASKS-17 merging contacts through the merge_contacts function moves every task to the winner", async ({
  world,
}) => {
  const user = await world.createUser("merge");
  const winner = await world.createContact(user.salesId, "Win", world.token);
  const loser = await world.createContact(user.salesId, "Lose", world.token);
  await world.createTask(winner, { text: "winner task" });
  await world.createTask(loser, { text: "loser task 1" });
  await world.createTask(loser, { text: "loser task 2", done_date: new Date().toISOString() });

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
  expect(response.status, await response.clone().text()).toBe(200);

  const tasks = await world.tasksOfContact(winner);
  expect(tasks.map((t) => t.text).sort()).toEqual([
    "loser task 1",
    "loser task 2",
    "winner task",
  ]);
  const gone = await world.admin.from("contacts").select("id").eq("id", loser);
  expect(gone.data).toEqual([]);
});

test("R-TASKS-18 global search returns only pending tasks matching text or raw type, newest first, after ranked results", async ({
  world,
}) => {
  const user = await world.createUser("search");
  const term = word();
  const rawType = word("ty");
  const contactId = await world.createContact(user.salesId, term, "Searchable");
  const other = await world.createContact(user.salesId, "Other", world.token);

  const old = await world.createTask(other, {
    text: `${term} old pending`,
    created_at: "2021-01-01T00:00:00Z",
  });
  const recent = await world.createTask(other, {
    text: `${term} recent pending`,
    created_at: "2024-01-01T00:00:00Z",
  });
  await world.createTask(other, {
    text: `${term} finished`,
    done_date: new Date().toISOString(),
  });
  const byType = await world.createTask(other, {
    text: "text without the word",
    type: rawType,
  });

  const client = await world.clientFor(user);
  const search = async (query: string, max?: number) => {
    const { data, error } = await client.rpc("global_search", {
      query,
      ...(max ? { max_results: max } : {}),
    });
    expect(error).toBeNull();
    return data as { resource: string; record_id: number; title: string }[];
  };

  const results = await search(term);
  const taskIds = results.filter((r) => r.resource === "tasks").map((r) => r.record_id);
  expect(taskIds).toEqual([recent.id, old.id]);
  expect(results.find((r) => r.resource === "tasks" && r.title.includes("finished"))).toBeUndefined();

  // Ranked resources (the contact) come before tasks, whose relevance is 0.
  const firstTask = results.findIndex((r) => r.resource === "tasks");
  const contactIdx = results.findIndex(
    (r) => r.resource === "contacts" && r.record_id === contactId,
  );
  expect(contactIdx).toBeGreaterThanOrEqual(0);
  expect(contactIdx).toBeLessThan(firstTask);

  // The raw type value is searchable.
  const typed = await search(rawType);
  expect(typed.map((r) => r.record_id)).toEqual([byType.id]);

  // max_results caps the tasks, keeping the most recent.
  const capped = (await search(term, 1)).filter((r) => r.resource === "tasks");
  expect(capped.map((r) => r.record_id)).toEqual([recent.id]);
});

test("R-TASKS-19 any authenticated user can read, update and delete a task assigned to someone else", async ({
  world,
}) => {
  const alice = await world.createUser("alice");
  const bob = await world.createUser("bob");
  const contactId = await world.createContact(alice.salesId, "Rls", world.token);
  const task = await world.createTask(contactId, {
    text: "alice's task",
    sales_id: alice.salesId,
  });

  const bobClient = await world.clientFor(bob);

  const read = await bobClient.from("tasks").select("*").eq("id", task.id);
  expect(read.data).toHaveLength(1);

  const update = await bobClient
    .from("tasks")
    .update({ text: "edited by bob" })
    .eq("id", task.id)
    .select("*");
  expect(update.error).toBeNull();
  expect(update.data).toHaveLength(1);
  expect((await world.getTask(task.id))?.text).toBe("edited by bob");

  const created = await bobClient
    .from("tasks")
    .insert({ contact_id: contactId, text: "bob's on alice's contact", sales_id: alice.salesId })
    .select("*");
  expect(created.error).toBeNull();

  const del = await bobClient.from("tasks").delete().eq("id", task.id).select("*");
  expect(del.error).toBeNull();
  expect(del.data).toHaveLength(1);
  expect(await world.getTask(task.id)).toBeNull();
});

test("R-TASKS-21 type, text, due_date and sales_id accept null in the database", async ({
  world,
}) => {
  const user = await world.createUser("nulls");
  const contactId = await world.createContact(user.salesId, "Nulls", world.token);

  const task = await world.createTask(contactId, {});

  expect(task.type).toBeNull();
  expect(task.text).toBeNull();
  expect(task.due_date).toBeNull();
  expect(task.sales_id).toBeNull();
});
