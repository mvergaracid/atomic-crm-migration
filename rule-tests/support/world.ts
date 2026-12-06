import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";

const clientOptions = {
  auth: { autoRefreshToken: false, persistSession: false },
};

export interface TestUser {
  userId: string;
  salesId: number;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface TaskRow {
  id: number;
  contact_id: number;
  type: string | null;
  text: string | null;
  due_date: string | null;
  done_date: string | null;
  sales_id: number | null;
  created_at: string;
}

const must = <T>(result: { data: T | null; error: { message: string } | null }) => {
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
};

/**
 * Owns every record a single test creates, and removes them afterwards, so tests
 * never depend on each other and leave the shared local database as they found it.
 */
export class World {
  readonly admin: SupabaseClient = createClient(
    env.supabaseUrl,
    env.serviceKey,
    clientOptions,
  );
  private users: TestUser[] = [];
  private contactIds: number[] = [];
  private companyIds: number[] = [];
  /** Unique token, safe to use in free text that is later searched for. */
  readonly token = `rt${randomUUID().replace(/-/g, "").slice(0, 12)}`;

  async createUser(label = "user"): Promise<TestUser> {
    const userId = randomUUID();
    const email = `${this.token}-${label}@rule-tests.example`;
    const password = "Passw0rd!rule-tests";
    const firstName = `Rt${label}`;
    const lastName = this.token;
    must(await this.admin.from("user_invitations").insert({ user_id: userId }));
    const { error } = await this.admin.auth.admin.createUser({
      id: userId,
      email,
      password,
      email_confirm: true,
      user_metadata: { first_name: firstName, last_name: lastName },
    });
    if (error) throw new Error(`createUser: ${error.message}`);
    const sales = must(
      await this.admin
        .from("sales")
        .select("id")
        .eq("user_id", userId)
        .single(),
    );
    const user = {
      userId,
      salesId: sales.id as number,
      email,
      password,
      firstName,
      lastName,
    };
    this.users.push(user);
    return user;
  }

  /** A client authenticated as the given user (row level security applies). */
  async clientFor(user: TestUser): Promise<SupabaseClient> {
    const client = createClient(env.supabaseUrl, env.anonKey, clientOptions);
    const { error } = await client.auth.signInWithPassword({
      email: user.email,
      password: user.password,
    });
    if (error) throw new Error(`signIn: ${error.message}`);
    return client;
  }

  async createCompany(name: string, salesId: number): Promise<number> {
    const row = must(
      await this.admin
        .from("companies")
        .insert({ name, sales_id: salesId })
        .select("id")
        .single(),
    );
    this.companyIds.push(row.id);
    return row.id;
  }

  async createContact(
    salesId: number,
    firstName: string,
    lastName: string,
    extra: Record<string, unknown> = {},
  ): Promise<number> {
    const now = new Date().toISOString();
    const row = must(
      await this.admin
        .from("contacts")
        .insert({
          first_name: firstName,
          last_name: lastName,
          sales_id: salesId,
          first_seen: now,
          last_seen: now,
          has_newsletter: false,
          tags: [],
          gender: "unknown",
          status: "cold",
          background: "",
          email_jsonb: [],
          phone_jsonb: [],
          ...extra,
        })
        .select("id")
        .single(),
    );
    this.contactIds.push(row.id);
    if (this.withNote) {
      // The dashboard shows the onboarding stepper until a contact note exists.
      must(
        await this.admin
          .from("contact_notes")
          .insert({ contact_id: row.id, text: `${this.token} note`, sales_id: salesId }),
      );
    }
    return row.id;
  }

  /** UI tests set this so the dashboard shows the task panel instead of the onboarding stepper. */
  withNote = false;

  /** Inserts a task with the service role (no row level security, no sales trigger). */
  async createTask(
    contactId: number,
    fields: Partial<Omit<TaskRow, "id" | "contact_id">> = {},
  ): Promise<TaskRow> {
    return must(
      await this.admin
        .from("tasks")
        .insert({ contact_id: contactId, ...fields })
        .select("*")
        .single(),
    ) as TaskRow;
  }

  async getTask(id: number): Promise<TaskRow | null> {
    const { data, error } = await this.admin
      .from("tasks")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data as TaskRow | null;
  }

  async tasksOfContact(contactId: number): Promise<TaskRow[]> {
    return must(
      await this.admin
        .from("tasks")
        .select("*")
        .eq("contact_id", contactId)
        .order("id"),
    ) as TaskRow[];
  }

  async getContact(id: number) {
    return must(
      await this.admin.from("contacts").select("*").eq("id", id).single(),
    ) as Record<string, any>;
  }

  async cleanup(): Promise<void> {
    // Contacts cascade to their tasks and notes; sales rows reference nothing else.
    if (this.contactIds.length) {
      await this.admin.from("contacts").delete().in("id", this.contactIds);
    }
    if (this.companyIds.length) {
      await this.admin.from("companies").delete().in("id", this.companyIds);
    }
    for (const user of this.users) {
      // Tasks assigned to this user on contacts that are not ours
      await this.admin.from("sales").delete().eq("id", user.salesId);
      await this.admin.from("user_invitations").delete().eq("user_id", user.userId);
      await this.admin.auth.admin.deleteUser(user.userId);
    }
    this.users = [];
    this.contactIds = [];
    this.companyIds = [];
  }
}
