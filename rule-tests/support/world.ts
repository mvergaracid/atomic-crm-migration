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

export interface DealRow {
  id: number;
  name: string;
  company_id: number | null;
  contact_ids: number[] | null;
  categories: string[] | null;
  stage: string;
  description: string | null;
  amount: number | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  expected_closing_date: string | null;
  sales_id: number | null;
  index: number | null;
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

  /** Inserts a tag. Its name always starts with the world token, which is how cleanup finds it. */
  async createTag(label: string, color = "#eeeeee"): Promise<number> {
    const row = must(
      await this.admin
        .from("tags")
        .insert({ name: `${this.token} ${label}`, color })
        .select("id")
        .single(),
    );
    return row.id as number;
  }

  private storageFiles: string[] = [];
  private dealIds: number[] = [];

  /**
   * Inserts a deal with the service role. The name always starts with the world
   * token, which is how deals created through the UI are found again at cleanup.
   */
  async createDeal(
    label: string,
    fields: Partial<Omit<DealRow, "id" | "name">> = {},
  ): Promise<DealRow> {
    const row = must(
      await this.admin
        .from("deals")
        .insert({
          name: `${this.token} ${label}`,
          stage: "opportunity",
          index: 0,
          amount: 0,
          categories: [],
          contact_ids: [],
          ...fields,
        })
        .select("*")
        .single(),
    ) as DealRow;
    this.dealIds.push(row.id);
    return row;
  }

  /** Inserts many deals in one request (for list-size rules). */
  async createDeals(rows: Record<string, unknown>[]): Promise<DealRow[]> {
    const data = must(
      await this.admin.from("deals").insert(rows).select("*"),
    ) as DealRow[];
    this.dealIds.push(...data.map((d) => d.id));
    return data;
  }

  async getDeal(id: number): Promise<DealRow | null> {
    const { data, error } = await this.admin
      .from("deals")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data as DealRow | null;
  }

  /** Deals whose name starts with the world token (created here or through the UI). */
  async myDeals(): Promise<DealRow[]> {
    return must(
      await this.admin
        .from("deals")
        .select("*")
        .like("name", `${this.token}%`)
        .order("id"),
    ) as DealRow[];
  }

  /** Makes a test user an administrator (test users are plain salespeople by default). */
  async makeAdmin(user: TestUser): Promise<void> {
    must(
      await this.admin
        .from("sales")
        .update({ administrator: true })
        .eq("id", user.salesId)
        .select("id"),
    );
  }

  private originalConfig: Record<string, unknown> | undefined;

  /**
   * Replaces the shared app configuration (stages, categories, ...) for the duration of the
   * test. The original value is restored at cleanup. The app reads it when it starts, so call
   * this before the first navigation.
   */
  async setConfiguration(config: Record<string, unknown>): Promise<void> {
    if (this.originalConfig === undefined) {
      const current = must(
        await this.admin.from("configuration").select("config").eq("id", 1).single(),
      );
      this.originalConfig = (current as { config: Record<string, unknown> }).config ?? {};
    }
    must(
      await this.admin.from("configuration").update({ config }).eq("id", 1).select("id"),
    );
  }

  /** Remembers a file of the attachments bucket to delete at cleanup. */
  trackStorageFile(name: string): void {
    this.storageFiles.push(name);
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
    // Deals first: they cascade to their notes, and deals made through the UI are found by name.
    await this.admin.from("deals").delete().like("name", `${this.token}%`);
    if (this.dealIds.length) {
      await this.admin.from("deals").delete().in("id", this.dealIds);
    }
    await this.admin.from("companies").delete().like("name", `${this.token}%`);
    await this.admin.from("tags").delete().like("name", `${this.token}%`);
    await this.admin.from("contacts").delete().like("last_name", `${this.token}%`);
    if (this.storageFiles.length) {
      await this.admin.storage.from("attachments").remove(this.storageFiles);
    }
    if (this.originalConfig !== undefined) {
      await this.admin
        .from("configuration")
        .update({ config: this.originalConfig })
        .eq("id", 1);
      this.originalConfig = undefined;
    }
    this.dealIds = [];
    this.storageFiles = [];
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
