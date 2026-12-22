import { Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { ConfigurationService } from '../core/configuration.service';
import { ToastService } from '../core/toast.service';
import { SelectComboboxComponent, SelectOption } from '../shared/select-combobox.component';
import { ContactSummary } from './contact.model';
import { ContactsApiService } from './contacts-api.service';

/**
 * Status of a contact, chosen among the configured note statuses plus None (stored as ''). The
 * choice shows at once; a failed save puts the previous status back and shows the error. Choosing
 * the current value sends nothing. Port of ContactStatusSelector in ContactInputs.tsx.
 */
@Component({
  selector: 'app-contact-status-selector',
  imports: [SelectComboboxComponent],
  template: `
    <app-select-combobox
      label=""
      [options]="options()"
      [value]="current()"
      (valueChange)="choose($event)"
    />
  `,
})
export class ContactStatusSelectorComponent {
  readonly contact = input.required<ContactSummary>();
  /** Emitted after a successful save, so the page reloads the contact. */
  readonly changed = output<void>();

  private readonly api = inject(ContactsApiService);
  private readonly configuration = inject(ConfigurationService);
  private readonly toast = inject(ToastService);

  protected readonly options = computed<SelectOption[]>(() => [
    { value: '', label: 'None' },
    ...this.configuration.noteStatuses().map((status) => ({
      value: status.value,
      label: status.label,
    })),
  ]);

  /** The shown status: the loaded one until the user chooses, then the chosen one. */
  protected readonly current = linkedSignal(() => this.contact().status ?? '');

  protected async choose(value: string): Promise<void> {
    // Compared with the loaded status: null and '' differ, so None on a null status is saved.
    if (value === this.contact().status) return;
    const previous = this.current();
    this.current.set(value);
    try {
      await this.api.update(this.contact().id, { status: value });
      this.changed.emit();
    } catch (error: unknown) {
      this.current.set(previous);
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
