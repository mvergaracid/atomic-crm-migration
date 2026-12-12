import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { TaskTypesService } from './task-types.service';
import { ConfigurationService } from './configuration.service';

export interface Identity {
  id: number;
  first_name: string;
  last_name: string;
  administrator: boolean;
}

/**
 * Supabase Auth session plus the signed-in salesperson. `identity.id` is the sales id
 * used as sales_id for new tasks and as the filter of the general task list.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService);
  private readonly taskTypes = inject(TaskTypesService);
  private readonly configuration = inject(ConfigurationService);

  readonly identity = signal<Identity | null>(null);

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await this.supabase.client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await this.loadIdentity();
    await this.taskTypes.load();
    await this.configuration.load();
  }

  /** Reads the salesperson of the current session; null when there is no session. */
  async loadIdentity(): Promise<Identity | null> {
    const { data: sessionData, error: sessionError } = await this.supabase.client.auth.getSession();
    const session = sessionError ? null : sessionData.session;
    if (!session) {
      this.identity.set(null);
      return null;
    }

    const { data, error } = await this.supabase.client
      .from('sales')
      .select('id, first_name, last_name, administrator')
      .eq('user_id', session.user.id)
      .single();
    if (error) {
      this.identity.set(null);
      return null;
    }
    this.identity.set(data);
    return data;
  }

  async signOut(): Promise<void> {
    await this.supabase.client.auth.signOut();
    this.identity.set(null);
    this.configuration.reset();
  }
}
