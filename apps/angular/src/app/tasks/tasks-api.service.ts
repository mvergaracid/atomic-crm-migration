import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../core/supabase.service';
import type { NewTaskInput, Task, TaskPatch } from './task.model';

const LIST_LIMIT = 1000;
const TASK_SELECT = '*, contact:contacts(id, first_name, last_name)';

/** Data calls on the tasks table. Every method throws an Error carrying the PostgREST message. */
@Injectable({ providedIn: 'root' })
export class TasksApiService {
  private readonly supabase = inject(SupabaseService);

  /** The signed-in salesperson's tasks, completed ones included, ordered by due date. */
  async listForSales(salesId: number): Promise<Task[]> {
    const { data, error } = await this.supabase.client
      .from('tasks')
      .select(TASK_SELECT)
      .eq('sales_id', salesId)
      .order('due_date', { ascending: true })
      .range(0, LIST_LIMIT - 1);
    if (error) throw new Error(error.message);
    return data as Task[];
  }

  /** Every owner's tasks of one contact, completed ones included, ordered by due date. */
  async listForContact(contactId: number): Promise<Task[]> {
    const { data, error } = await this.supabase.client
      .from('tasks')
      .select(TASK_SELECT)
      .eq('contact_id', contactId)
      .order('due_date', { ascending: true })
      .range(0, LIST_LIMIT - 1);
    if (error) throw new Error(error.message);
    return data as Task[];
  }

  async create(payload: NewTaskInput): Promise<Task> {
    const { data, error } = await this.supabase.client
      .from('tasks')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as Task;
  }

  async update(id: number, patch: TaskPatch): Promise<Task> {
    const { data, error } = await this.supabase.client
      .from('tasks')
      .update(patch)
      .eq('id', id)
      .select(TASK_SELECT)
      .single();
    if (error) throw new Error(error.message);
    return data as Task;
  }

  async remove(id: number): Promise<void> {
    const { error } = await this.supabase.client.from('tasks').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  /** Sets contacts.last_seen from the browser clock; the database has no trigger for it. */
  async touchContactLastSeen(contactId: number): Promise<void> {
    const { error } = await this.supabase.client
      .from('contacts')
      .update({ last_seen: new Date().toISOString() })
      .eq('id', contactId);
    if (error) throw new Error(error.message);
  }
}
