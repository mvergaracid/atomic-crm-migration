import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../core/supabase.service';
import { DealAttachment, DealNote } from './deal.model';

const NOTES_PAGE_SIZE = 25;
const ATTACHMENTS_BUCKET = 'attachments';

/** Payload of a new note; `attachments` is sent only when at least one file was uploaded. */
export interface DealNoteInput {
  deal_id: number;
  sales_id: number;
  text: string;
  date: string;
  attachments?: DealAttachment[];
}

interface ErrorLike {
  message: string;
}

function unwrap<T>(result: { data: unknown; error: ErrorLike | null }): T {
  if (result.error) throw new Error(result.error.message);
  return (result.data ?? null) as T;
}

/** The extension of a file name, dot included, or '' when the name has no dot. */
function extensionOf(fileName: string): string {
  return fileName.includes('.') ? `.${fileName.split('.').pop()}` : '';
}

/** Notes of a deal and the upload of their attachments, as the React Supabase provider does. */
@Injectable({ providedIn: 'root' })
export class DealNotesApiService {
  private readonly supabase = inject(SupabaseService);

  /** One page of a deal's notes, newest first (date descending, nulls last), 25 per page. */
  async page(dealId: number, pageIndex: number): Promise<DealNote[]> {
    const from = pageIndex * NOTES_PAGE_SIZE;
    return unwrap<DealNote[]>(
      await this.supabase.client
        .from('deal_notes')
        .select('*')
        .eq('deal_id', dealId)
        .order('date', { ascending: false, nullsFirst: false })
        .range(from, from + NOTES_PAGE_SIZE - 1),
    );
  }

  async create(payload: DealNoteInput): Promise<DealNote> {
    return unwrap<DealNote>(
      await this.supabase.client.from('deal_notes').insert(payload).select('*').single(),
    );
  }

  /** Uploads one file under a random name and returns the attachment reference to store. */
  async uploadAttachment(file: File): Promise<DealAttachment> {
    const path = `${Math.random()}${extensionOf(file.name)}`;
    const bucket = this.supabase.client.storage.from(ATTACHMENTS_BUCKET);
    const { error } = await bucket.upload(path, file);
    if (error) throw new Error('Failed to upload attachment');
    const { data } = bucket.getPublicUrl(path);
    return { src: data.publicUrl, title: file.name, path, type: file.type };
  }
}
