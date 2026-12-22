import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../core/supabase.service';
import { Tag } from './contact.model';
import { unwrap } from './supabase-result';

/** Data calls on the tags table. */
@Injectable({ providedIn: 'root' })
export class TagsApiService {
  private readonly supabase = inject(SupabaseService);

  /** The first tags by name, ascending (10 for the filters and the show page, 1000 for the bulk tag dialog). */
  async firstTags(limit: number): Promise<Tag[]> {
    return unwrap(
      await this.supabase.client
        .from('tags')
        .select('*')
        .order('name', { ascending: true })
        .range(0, limit - 1),
    );
  }

  async byIds(ids: number[]): Promise<Tag[]> {
    if (ids.length === 0) return [];
    return unwrap(await this.supabase.client.from('tags').select('*').in('id', ids));
  }

  async create(payload: Pick<Tag, 'name' | 'color'>): Promise<Tag> {
    return unwrap(await this.supabase.client.from('tags').insert(payload).select('*').single());
  }
}
