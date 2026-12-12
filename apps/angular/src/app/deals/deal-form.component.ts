import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { ConfigurationService } from '../core/configuration.service';
import { ToastService } from '../core/toast.service';
import {
  AutocompleteComboboxComponent,
  AutocompleteOption,
} from '../shared/autocomplete-combobox.component';
import {
  MultiSelectComboboxComponent,
  MultiSelectOption,
} from '../shared/multi-select-combobox.component';
import { SelectComboboxComponent, SelectOption } from '../shared/select-combobox.component';
import { ContactOption, DealsApiService } from './deals-api.service';
import { validateClosingDate } from './deal-utils';

/** Editable values of the deal form, as the user leaves them (before validation). */
export interface DealFormValues {
  name: string;
  description: string;
  company_id: number | null;
  companyLabel: string | null;
  contact_ids: number[];
  categories: string[];
  amount: number | null;
  expected_closing_date: string;
  stage: string | null;
}

/** Values after validation: the required fields are present. */
export interface DealFormSubmission extends DealFormValues {
  company_id: number;
  amount: number;
  stage: string;
}

export type DealFormErrorField = 'name' | 'company_id' | 'amount' | 'stage' | 'expected_closing_date';

export type DealFormErrors = Partial<Record<DealFormErrorField, string>>;

export interface DealFormCheck {
  errors: DealFormErrors;
  submission: DealFormSubmission | null;
}

/**
 * Validates the form the way the React form does on Save: required name, company, budget and
 * stage, and a closing date within the database limits. Nothing else is checked here.
 */
export function checkDealForm(values: DealFormValues): DealFormCheck {
  const errors: DealFormErrors = {};
  if (!values.name) errors.name = 'Required';
  if (values.company_id === null) errors.company_id = 'Required';
  if (values.amount === null) errors.amount = 'Required';
  if (!values.stage) errors.stage = 'Required';
  const closingError = validateClosingDate(values.expected_closing_date);
  if (closingError) errors.expected_closing_date = closingError;

  const { company_id, amount, stage } = values;
  if (Object.keys(errors).length > 0 || company_id === null || amount === null || !stage) {
    return { errors, submission: null };
  }
  return { errors, submission: { ...values, company_id, amount, stage } };
}

function inputValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
}

function contactLabel(contact: ContactOption): string {
  return `${contact.first_name} ${contact.last_name}`;
}

function contactDetail(contact: ContactOption): string {
  return [contact.title, contact.company_name].filter(Boolean).join(', ');
}

/**
 * Fields of a deal, shared by the create and edit dialogs. The form keeps its own copy of the
 * initial values and emits only validated submissions. Field order and labels follow React.
 */
@Component({
  selector: 'app-deal-form',
  imports: [AutocompleteComboboxComponent, MultiSelectComboboxComponent, SelectComboboxComponent],
  templateUrl: './deal-form.component.html',
  styles: `
    .error {
      display: block;
      color: #b91c1c;
      font-size: 0.875rem;
    }
  `,
})
export class DealFormComponent implements OnInit {
  private readonly api = inject(DealsApiService);
  private readonly configuration = inject(ConfigurationService);
  private readonly toast = inject(ToastService);

  readonly initial = input.required<DealFormValues>();
  readonly submitted = output<DealFormSubmission>();
  readonly cancelled = output<void>();

  protected readonly values = signal<DealFormValues>({
    name: '',
    description: '',
    company_id: null,
    companyLabel: null,
    contact_ids: [],
    categories: [],
    amount: null,
    expected_closing_date: '',
    stage: null,
  });
  /** Budget text as typed; an empty text saves 0 (NumberInput parity). */
  protected readonly amountText = signal('');
  protected readonly errors = signal<DealFormErrors>({});
  protected readonly companyOptions = signal<AutocompleteOption[]>([]);
  protected readonly contactOptions = signal<MultiSelectOption[]>([]);
  protected readonly contactLabels = signal<Map<string | number, string>>(new Map());

  protected readonly stageOptions = computed<SelectOption[]>(() =>
    this.configuration.dealStages().map((stage) => ({ value: stage.value, label: stage.label })),
  );
  protected readonly categoryOptions = computed<MultiSelectOption[]>(() =>
    this.configuration
      .dealCategories()
      .map((category) => ({ value: category.value, label: category.label })),
  );

  ngOnInit(): void {
    const initial = this.initial();
    this.values.set({
      ...initial,
      contact_ids: [...initial.contact_ids],
      categories: [...initial.categories],
    });
    this.amountText.set(initial.amount === null ? '' : String(initial.amount));
    void this.run(() => this.loadSelectedContacts(initial.contact_ids));
  }

  protected setText(
    field: 'name' | 'description' | 'expected_closing_date',
    event: Event,
  ): void {
    const value = inputValue(event);
    this.values.update((current) => ({ ...current, [field]: value }));
  }

  protected setAmount(event: Event): void {
    const text = inputValue(event);
    const parsed = parseFloat(text);
    const amount = text === '' || Number.isNaN(parsed) ? 0 : parsed;
    this.amountText.set(text);
    this.values.update((current) => ({ ...current, amount }));
  }

  protected chooseCompany(companyId: number | null): void {
    const label = this.companyOptions().find((option) => option.value === companyId)?.label;
    this.values.update((current) => ({
      ...current,
      company_id: companyId,
      companyLabel: companyId === null ? null : (label ?? current.companyLabel),
    }));
  }

  protected chooseContacts(selected: (string | number)[]): void {
    const contactIds = selected.filter((value): value is number => typeof value === 'number');
    this.values.update((current) => ({ ...current, contact_ids: contactIds }));
  }

  protected chooseCategories(selected: (string | number)[]): void {
    const categories = selected.filter((value): value is string => typeof value === 'string');
    this.values.update((current) => ({ ...current, categories }));
  }

  protected chooseStage(stage: string | null): void {
    this.values.update((current) => ({ ...current, stage }));
  }

  protected searchCompanies(text: string): void {
    void this.run(async () => {
      const rows = await this.api.searchCompanies(text);
      this.companyOptions.set(rows.map((row) => ({ value: row.id, label: row.name })));
    });
  }

  protected searchContacts(text: string): void {
    void this.run(async () => {
      const rows = await this.api.searchContacts(text);
      this.contactOptions.set(
        rows.map((row) => ({
          value: row.id,
          label: contactLabel(row),
          detail: contactDetail(row),
        })),
      );
      this.contactLabels.update(
        (labels) =>
          new Map([...labels, ...rows.map((row): [number, string] => [row.id, contactLabel(row)])]),
      );
    });
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    const check = checkDealForm(this.values());
    this.errors.set(check.errors);
    if (check.submission) this.submitted.emit(check.submission);
  }

  private async loadSelectedContacts(ids: number[]): Promise<void> {
    const rows = await this.api.contactsByIds(ids);
    this.contactLabels.set(new Map(rows.map((row) => [row.id, contactLabel(row)])));
  }

  private async run(task: () => Promise<void>): Promise<void> {
    try {
      await task();
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
