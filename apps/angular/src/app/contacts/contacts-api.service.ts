import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../core/supabase.service';

/** One row of the contacts_summary view. nb_tasks counts pending tasks only (computed by the database). */
export interface ContactSummary {
  id: number;
  first_name: string | null;
  last_name: string | null;
  nb_tasks: number;
}

/** Data calls on the contacts and contacts_summary tables. */
@Injectable({ providedIn: 'root' })
export class ContactsApiService {
  private readonly supabase = inject(SupabaseService);

  async getSummary(id: number): Promise<ContactSummary> {
    const { data, error } = await this.supabase.client
      .from('contacts_summary')
      .select('id, first_name, last_name, nb_tasks')
      .eq('id', id)
      .single();
    if (error) throw new Error(error.message);
    return data as ContactSummary;
  }
}
