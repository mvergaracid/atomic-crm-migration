import { Injectable, computed, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import {
  AppConfiguration,
  DEFAULT_CONFIGURATION,
  LabeledValue,
  NoteStatus,
} from './default-configuration';

/**
 * App configuration: the defaults shallow-merged with the stored configuration, like
 * React's ConfigurationContext (a stored key replaces the whole default value).
 */
@Injectable({ providedIn: 'root' })
export class ConfigurationService {
  private readonly supabase = inject(SupabaseService);

  readonly stored = signal<Record<string, unknown>>({});

  readonly config = computed<AppConfiguration>(
    () => ({ ...DEFAULT_CONFIGURATION, ...this.stored() }) as AppConfiguration,
  );

  readonly dealStages = computed<LabeledValue[]>(() => this.config().dealStages);
  readonly dealCategories = computed<LabeledValue[]>(() => this.config().dealCategories);
  readonly dealPipelineStatuses = computed<string[]>(() => this.config().dealPipelineStatuses);
  readonly currency = computed<string>(() => this.config().currency);
  readonly noteStatuses = computed<NoteStatus[]>(() => this.config().noteStatuses);

  /** Reads the stored configuration row; an empty object when there is none. */
  async fetchStoredConfig(): Promise<Record<string, unknown>> {
    const { data, error } = await this.supabase.client
      .from('configuration')
      .select('config')
      .eq('id', 1)
      .maybeSingle();
    if (error) throw new Error(error.message);

    const stored: unknown = data?.config;
    return isRecord(stored) ? stored : {};
  }

  /** Loads the stored configuration; on error the current configuration is kept. */
  async load(): Promise<void> {
    let config: Record<string, unknown>;
    try {
      config = await this.fetchStoredConfig();
    } catch {
      return;
    }
    if (Object.keys(config).length > 0) {
      this.stored.set(config);
    }
  }

  setStored(config: Record<string, unknown>): void {
    this.stored.set(config);
  }

  /** Forgets the stored configuration (on sign-out, as React does). */
  reset(): void {
    this.stored.set({});
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
