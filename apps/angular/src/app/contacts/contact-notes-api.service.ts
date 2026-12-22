import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../core/supabase.service';
import { ContactNote } from './contact.model';
import { DESCENDING_NULLS_LAST, unwrap } from './supabase-result';

const NOTES_PAGE_SIZE = 25;

/** Data calls on the contact_notes table. */
@Injectable({ providedIn: 'root' })
export class ContactNotesApiService {
  private readonly supabase = inject(SupabaseService);

  /** One page of a contact's notes, newest date first, 25 per page (pageIndex starts at 0). */
  async page(contactId: number, pageIndex: number): Promise<ContactNote[]> {
    const first = pageIndex * NOTES_PAGE_SIZE;
    return unwrap(
      await this.supabase.client
        .from('contact_notes')
        .select('*')
        .eq('contact_id', contactId)
        .order('date', DESCENDING_NULLS_LAST)
        .range(first, first + NOTES_PAGE_SIZE - 1),
    );
  }

  /**
   * Inserts a note. The caller sends the fields of the form (the database fills the rest); the
   * last_seen update of the contact is done by the database trigger.
   */
  async create(payload: Partial<ContactNote>): Promise<ContactNote> {
    return unwrap(
      await this.supabase.client.from('contact_notes').insert(payload).select('*').single(),
    );
  }
}
