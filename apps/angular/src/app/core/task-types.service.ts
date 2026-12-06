import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';

export interface TaskType {
  value: string;
  label: string;
}

export const DEFAULT_TASK_TYPES: TaskType[] = [
  { value: 'none', label: 'None' },
  { value: 'email', label: 'Email' },
  { value: 'demo', label: 'Demo' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'meeting', label: 'Meeting' },
  { value: 'follow-up', label: 'Follow-up' },
  { value: 'thank-you', label: 'Thank you' },
  { value: 'ship', label: 'Ship' },
  { value: 'call', label: 'Call' },
];

function isTaskType(value: unknown): value is TaskType {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate['value'] === 'string' && typeof candidate['label'] === 'string';
}

function isTaskTypeList(value: unknown): value is TaskType[] {
  return Array.isArray(value) && value.length > 0 && value.every(isTaskType);
}

/**
 * Task types the app offers. The stored configuration overrides the defaults when it
 * holds a non-empty list; on any error the defaults are kept.
 */
@Injectable({ providedIn: 'root' })
export class TaskTypesService {
  private readonly supabase = inject(SupabaseService);

  readonly taskTypes = signal<TaskType[]>(DEFAULT_TASK_TYPES);

  async load(): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('configuration')
      .select('config')
      .eq('id', 1)
      .maybeSingle();
    if (error) return;

    const stored: unknown = (data?.config as Record<string, unknown> | null | undefined)?.[
      'taskTypes'
    ];
    if (isTaskTypeList(stored)) {
      this.taskTypes.set(stored);
    }
  }
}

/**
 * Label shown for a task type: null when there is nothing to show ('none', empty or
 * missing), the configured label when the value is known, else the raw value.
 */
export function labelForType(type: string | null | undefined, types: TaskType[]): string | null {
  if (type === null || type === undefined || type === '' || type === 'none') return null;
  return types.find((taskType) => taskType.value === type)?.label ?? type;
}
