import { Component, computed, inject, signal } from '@angular/core';
import { ConfigurationService } from '../core/configuration.service';
import {
  AppConfiguration,
  DEFAULT_CONFIGURATION,
  LabeledValue,
} from '../core/default-configuration';
import { SupabaseService } from '../core/supabase.service';
import { ToastService } from '../core/toast.service';
import { DealsApiService } from '../deals/deals-api.service';
import { Deal } from '../deals/deal.model';
import { SettingsItemsListComponent, SettingsLabelChange, SettingsMove } from './settings-items-list.component';
import { ensureValues, validateItemsInUse } from './settings-validation';

interface CurrencyChoice {
  value: string;
  label: string;
}

/** Settings page, deals section only (route /settings, administrators). */
@Component({
  selector: 'app-settings-page',
  imports: [SettingsItemsListComponent],
  templateUrl: './settings-page.component.html',
})
export class SettingsPage {
  private readonly configuration = inject(ConfigurationService);
  private readonly supabase = inject(SupabaseService);
  private readonly api = inject(DealsApiService);
  private readonly toast = inject(ToastService);

  protected readonly ready = signal(false);
  protected readonly saving = signal(false);
  protected readonly deals = signal<Deal[] | null>(null);

  protected readonly currency = signal('USD');
  protected readonly stages = signal<LabeledValue[]>([]);
  protected readonly categories = signal<LabeledValue[]>([]);
  protected readonly pipelineStatuses = signal<string[]>([]);
  protected readonly stageError = signal<string | null>(null);
  protected readonly categoryError = signal<string | null>(null);

  protected readonly currencyChoices = computed<CurrencyChoice[]>(() => listCurrencies());

  /** Fields saved as they are: title, sections and logos come from the merged configuration. */
  private base: AppConfiguration = DEFAULT_CONFIGURATION;
  private storedLogos: Record<string, unknown> = {};

  constructor() {
    void this.load();
  }

  protected setCurrency(event: Event): void {
    this.currency.set((event.target as HTMLSelectElement).value);
  }

  protected setStageLabel(change: SettingsLabelChange): void {
    this.stages.update((list) => withLabel(list, change));
  }

  protected setCategoryLabel(change: SettingsLabelChange): void {
    this.categories.update((list) => withLabel(list, change));
  }

  protected addStage(): void {
    this.stages.update((list) => [...list, { value: '', label: '' }]);
  }

  protected addCategory(): void {
    this.categories.update((list) => [...list, { value: '', label: '' }]);
  }

  protected removeStage(index: number): void {
    this.stages.update((list) => list.filter((_, i) => i !== index));
  }

  protected removeCategory(index: number): void {
    this.categories.update((list) => list.filter((_, i) => i !== index));
  }

  protected moveStage(move: SettingsMove): void {
    this.stages.update((list) => moved(list, move));
  }

  protected isPipelineStatus(value: string): boolean {
    return this.pipelineStatuses().includes(value);
  }

  protected togglePipelineStatus(value: string): void {
    this.pipelineStatuses.update((list) =>
      list.includes(value) ? list.filter((status) => status !== value) : [...list, value],
    );
  }

  protected cancel(): void {
    history.back();
  }

  protected async save(): Promise<void> {
    const stages = ensureValues(this.stages());
    const categories = ensureValues(this.categories());
    const deals = this.deals();

    const stageError = validateItemsInUse(stages, deals, 'stage', 'stages');
    const categoryError = validateItemsInUse(categories, deals, 'categories', 'categories');
    this.stageError.set(stageError);
    this.categoryError.set(categoryError);
    if (stageError !== null || categoryError !== null) return;

    const config = {
      title: this.base.title,
      ...this.storedLogos,
      currency: this.currency(),
      companySectors: ensureValues(this.base.companySectors),
      dealCategories: categories,
      taskTypes: ensureValues(this.base.taskTypes),
      dealStages: stages,
      dealPipelineStatuses: this.pipelineStatuses(),
      noteStatuses: ensureValues(this.base.noteStatuses),
    };

    this.saving.set(true);
    try {
      const { data, error } = await this.supabase.client
        .from('configuration')
        .update({ config })
        .eq('id', 1)
        .select('config')
        .single();
      if (error) throw new Error(error.message);
      this.configuration.setStored(asRecord(data?.config));
      this.toast.show('Configuration saved successfully');
    } catch {
      this.toast.show('Failed to save configuration');
    } finally {
      this.saving.set(false);
    }
  }

  /** Reads the stored configuration and the deals fresh, then fills the form. */
  private async load(): Promise<void> {
    const [stored, deals] = await Promise.all([
      this.configuration.fetchStoredConfig().catch(() => ({}) as Record<string, unknown>),
      this.api.listDealsForSettings().catch(() => null),
    ]);
    const merged = { ...DEFAULT_CONFIGURATION, ...stored } as AppConfiguration;

    this.base = merged;
    this.storedLogos = pickLogos(stored);
    this.currency.set(merged.currency);
    this.stages.set(merged.dealStages);
    this.categories.set(merged.dealCategories);
    this.pipelineStatuses.set(merged.dealPipelineStatuses);
    this.deals.set(deals);
    this.ready.set(true);
  }
}

function withLabel(list: LabeledValue[], change: SettingsLabelChange): LabeledValue[] {
  return list.map((item, i) => (i === change.index ? { ...item, label: change.label } : item));
}

function moved(list: LabeledValue[], move: SettingsMove): LabeledValue[] {
  const target = move.index + move.delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[move.index], next[target]] = [next[target], next[move.index]];
  return next;
}

function pickLogos(stored: Record<string, unknown>): Record<string, unknown> {
  const logos: Record<string, unknown> = {};
  for (const key of ['lightModeLogo', 'darkModeLogo']) {
    if (key in stored) logos[key] = stored[key];
  }
  return logos;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function listCurrencies(): CurrencyChoice[] {
  const displayNames = new Intl.DisplayNames(navigator.languages as string[], { type: 'currency' });
  return Intl.supportedValuesOf('currency').map((code) => ({
    value: code,
    label: `${code} – ${displayNames.of(code)}`,
  }));
}
