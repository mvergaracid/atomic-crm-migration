import { env } from "../support/env";
import type { TestUser, World } from "../support/world";

/** Calls the merge_contacts edge function as the given user (the same call both front ends make). */
export const mergeAs = async (world: World, user: TestUser, body: unknown, method = "POST") => {
  const client = await world.clientFor(user);
  const { data: session } = await client.auth.getSession();
  return fetch(`${env.supabaseUrl}/functions/v1/merge_contacts`, {
    method,
    headers: {
      "Content-Type": "application/json",
      apikey: env.anonKey,
      Authorization: `Bearer ${session.session!.access_token}`,
    },
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });
};

/** Milliseconds since epoch of a timestamp read back from the database. */
export const ms = (value: string | null): number => new Date(value as string).getTime();
