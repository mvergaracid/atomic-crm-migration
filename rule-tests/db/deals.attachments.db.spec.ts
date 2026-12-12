import { execFileSync } from "node:child_process";
import { test, expect } from "../support/fixtures";
import { env } from "../support/env";
import type { World } from "../support/world";

// Deal note attachments: the storage cleanup that the database triggers after a note
// changes. Needs the local Supabase stack (database, storage, edge functions).

/** Same shape as the names the app generates: the number of Math.random() plus the extension. */
const uploadAttachment = async (world: World) => {
  const name = `0.${Date.now()}${Math.floor(Math.random() * 1e9)}.txt`;
  const { error } = await world.admin.storage
    .from("attachments")
    .upload(name, new Blob(["rule test"], { type: "text/plain" }));
  expect(error).toBeNull();
  world.trackStorageFile(name);
  return {
    name,
    attachment: {
      title: name,
      type: "text/plain",
      path: name,
      src: `${env.supabaseUrl}/storage/v1/object/public/attachments/${name}`,
    },
  };
};

const fileExists = async (world: World, name: string) => {
  const { data } = await world.admin.storage.from("attachments").list("", { search: name });
  return (data ?? []).some((file) => file.name === name);
};

let userCount = 0;

const dealWithNote = async (world: World, attachments: unknown[]) => {
  const user = await world.createUser(`owner${userCount++}`);
  const deal = await world.createDeal("with note", { sales_id: user.salesId });
  const note = await world.admin
    .from("deal_notes")
    .insert({ deal_id: deal.id, text: "n", sales_id: user.salesId, attachments })
    .select("id")
    .single();
  expect(note.error).toBeNull();
  return { user, dealId: deal.id, noteId: note.data!.id as number };
};

test("R-DEALS-61 changing the attachments of a deal note, deleting the note, or deleting its deal removes the stored files", async ({
  world,
}) => {
  const edited = await uploadAttachment(world);
  const deletedNote = await uploadAttachment(world);
  const deletedDeal = await uploadAttachment(world);
  const kept = await uploadAttachment(world);

  const a = await dealWithNote(world, [edited.attachment, kept.attachment]);
  const b = await dealWithNote(world, [deletedNote.attachment]);
  const c = await dealWithNote(world, [deletedDeal.attachment]);

  // An edit that drops one attachment deletes only that file.
  const clientA = await world.clientFor(a.user);
  const update = await clientA
    .from("deal_notes")
    .update({ attachments: [kept.attachment] })
    .eq("id", a.noteId);
  expect(update.error).toBeNull();
  await expect.poll(() => fileExists(world, edited.name), { timeout: 15000 }).toBe(false);
  expect(await fileExists(world, kept.name)).toBe(true);

  // Deleting the note deletes its files.
  const clientB = await world.clientFor(b.user);
  expect((await clientB.from("deal_notes").delete().eq("id", b.noteId)).error).toBeNull();
  await expect.poll(() => fileExists(world, deletedNote.name), { timeout: 15000 }).toBe(false);

  // Deleting the deal cascades to its notes, which also deletes their files.
  const clientC = await world.clientFor(c.user);
  expect((await clientC.from("deals").delete().eq("id", c.dealId)).error).toBeNull();
  await expect.poll(() => fileExists(world, deletedDeal.name), { timeout: 15000 }).toBe(false);
});

test("R-DEALS-62 a note deleted without an authorization header (direct SQL) keeps its files in storage", async ({
  world,
}) => {
  const file = await uploadAttachment(world);
  const control = await uploadAttachment(world);
  const direct = await dealWithNote(world, [file.attachment]);
  const viaApi = await dealWithNote(world, [control.attachment]);

  // psql inside the database container runs without any request headers.
  execFileSync(
    "docker",
    [
      "exec",
      "supabase_db_atomic-crm-demo",
      "psql",
      "-U",
      "postgres",
      "-c",
      `delete from public.deal_notes where id = ${direct.noteId}`,
    ],
    { stdio: "ignore", timeout: 30000 },
  );
  const noteGone = await world.admin.from("deal_notes").select("id").eq("id", direct.noteId);
  expect(noteGone.data).toEqual([]);

  // Control: the same deletion through the API (with a session) does clean up, which proves
  // the cleanup was running and gives the direct deletion time to have taken effect.
  const client = await world.clientFor(viaApi.user);
  await client.from("deal_notes").delete().eq("id", viaApi.noteId);
  await expect.poll(() => fileExists(world, control.name), { timeout: 15000 }).toBe(false);

  expect(await fileExists(world, file.name)).toBe(true);
});

test("R-DEALS-63 a stored file is deleted only when no record references it any more", async ({
  world,
}) => {
  const shared = await uploadAttachment(world);
  const own = await uploadAttachment(world);
  const a = await dealWithNote(world, [shared.attachment, own.attachment]);
  const b = await dealWithNote(world, [shared.attachment]);

  const client = await world.clientFor(a.user);
  expect((await client.from("deal_notes").delete().eq("id", a.noteId)).error).toBeNull();

  // The unshared file goes away, the one still referenced by the other note stays.
  await expect.poll(() => fileExists(world, own.name), { timeout: 15000 }).toBe(false);
  expect(await fileExists(world, shared.name)).toBe(true);

  // Once the last reference is gone, the file is deleted too.
  const clientB = await world.clientFor(b.user);
  expect((await clientB.from("deal_notes").delete().eq("id", b.noteId)).error).toBeNull();
  await expect.poll(() => fileExists(world, shared.name), { timeout: 15000 }).toBe(false);
});
