import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import {
  AutocompleteComboboxComponent,
  AutocompleteOption,
} from '../shared/autocomplete-combobox.component';
import { SelectComboboxComponent, SelectOption } from '../shared/select-combobox.component';
import { ContactAvatarComponent } from './contact-avatar.component';
import {
  CONTACT_GENDERS,
  PERSONAL_INFO_TYPES,
  namesFromEmail,
  newEmailRow,
  newPhoneRow,
  validateEmail,
  validateLinkedinUrl,
} from './contact-model';
import { Contact, EmailEntry, PhoneEntry, SalesPerson } from './contact.model';
import { ContactsApiService } from './contacts-api.service';

/** Editable values of the contact form, as the user leaves them (before validation). */
/** A type alias (not an interface) so it is assignable to the index-signature helpers of contact-model. */
export type ContactFormValues = {
  gender: string | null;
  first_name: string | null;
  last_name: string | null;
  title: string | null;
  company_id: number | null;
  email_jsonb: EmailEntry[];
  phone_jsonb: PhoneEntry[];
  linkedin_url: string | null;
  background: string | null;
  has_newsletter: boolean;
  sales_id: number | null;
};

/** Field errors of the form. Row errors are aligned by index with the email and phone rows. */
export interface ContactFormErrors {
  first_name?: string;
  last_name?: string;
  sales_id?: string;
  linkedin_url?: string;
  emails: (string | null)[];
  phones: (string | null)[];
}

export interface ContactFormCheck {
  errors: ContactFormErrors;
  valid: boolean;
}

const REQUIRED = 'Required';

/**
 * Validates the form on Save and on each later change: first and last name, account manager,
 * each non-empty email (phones are not validated) and the LinkedIn URL.
 */
export function checkContactForm(values: ContactFormValues): ContactFormCheck {
  const errors: ContactFormErrors = {
    emails: values.email_jsonb.map((row) => validateEmail(row.email)),
    phones: values.phone_jsonb.map(() => null),
  };
  if (!values.first_name) errors.first_name = REQUIRED;
  if (!values.last_name) errors.last_name = REQUIRED;
  if (values.sales_id === null) errors.sales_id = REQUIRED;
  const linkedinError = validateLinkedinUrl(values.linkedin_url);
  if (linkedinError) errors.linkedin_url = linkedinError;

  const valid =
    !errors.first_name &&
    !errors.last_name &&
    !errors.sales_id &&
    !errors.linkedin_url &&
    errors.emails.every((message) => message === null);
  return { errors, valid };
}

/** Empty text becomes null, so the cleaning step drops empty rows (R-05). */
function emptyToNull(text: string | null): string | null {
  return text === '' ? null : text;
}

/** Values to save: every empty text is null. Only valid forms reach this. */
function toSubmission(values: ContactFormValues): ContactFormValues {
  return {
    ...values,
    first_name: emptyToNull(values.first_name),
    last_name: emptyToNull(values.last_name),
    title: emptyToNull(values.title),
    linkedin_url: emptyToNull(values.linkedin_url),
    background: emptyToNull(values.background),
    email_jsonb: values.email_jsonb.map((row) => ({ ...row, email: emptyToNull(row.email) })),
    phone_jsonb: values.phone_jsonb.map((row) => ({ ...row, number: emptyToNull(row.number) })),
  };
}

function inputValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
}

function salesLabel(sale: SalesPerson): string {
  return `${sale.first_name} ${sale.last_name}`;
}

const TYPE_OPTIONS: SelectOption[] = PERSONAL_INFO_TYPES.map((type) => ({ value: type, label: type }));

/**
 * Contact fields shared by the create page, the edit page and the mobile sheets. The form keeps
 * its own copy of the initial values and emits only validated submissions. Labels follow React.
 * It never sends the avatar: the database trigger computes it.
 */
@Component({
  selector: 'app-contact-form',
  imports: [AutocompleteComboboxComponent, ContactAvatarComponent, SelectComboboxComponent],
  templateUrl: './contact-form.component.html',
  styleUrl: './contact-form.component.css',
})
export class ContactFormComponent implements OnInit {
  private readonly api = inject(ContactsApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly initial = input.required<ContactFormValues>();
  /** Display only, for the avatar at the top of the form. */
  readonly avatar = input<Contact['avatar']>(null);
  readonly submitted = output<ContactFormValues>();
  readonly cancelled = output<void>();

  protected readonly genders = CONTACT_GENDERS;
  protected readonly typeOptions = TYPE_OPTIONS;

  protected readonly values = signal<ContactFormValues>({
    gender: null,
    first_name: null,
    last_name: null,
    title: null,
    company_id: null,
    email_jsonb: [newEmailRow()],
    phone_jsonb: [newPhoneRow()],
    linkedin_url: null,
    background: null,
    has_newsletter: false,
    sales_id: null,
  });
  /** Errors are shown from the first Save on, and then follow every change. */
  protected readonly attempted = signal(false);
  protected readonly companyLabel = signal<string | null>(null);
  protected readonly companyOptions = signal<AutocompleteOption[]>([]);
  private readonly salesList = signal<SalesPerson[]>([]);

  protected readonly errors = computed<ContactFormErrors>(() => {
    if (!this.attempted()) return { emails: [], phones: [] };
    return checkContactForm(this.values()).errors;
  });

  protected readonly avatarContact = computed(() => ({
    avatar: this.avatar(),
    first_name: this.values().first_name,
    last_name: this.values().last_name,
  }));

  /** Active salespeople; while they load, the current manager is shown from the identity. */
  protected readonly salesOptions = computed<SelectOption[]>(() => {
    const options = this.salesList().map((sale) => ({
      value: String(sale.id),
      label: salesLabel(sale),
    }));
    const managerId = this.values().sales_id;
    const identity = this.auth.identity();
    const isListed = options.some((option) => option.value === String(managerId));
    if (managerId !== null && !isListed && identity?.id === managerId) {
      return [{ value: String(managerId), label: salesLabel(identity) }, ...options];
    }
    return options;
  });

  protected readonly managerValue = computed(() => {
    const managerId = this.values().sales_id;
    return managerId === null ? null : String(managerId);
  });

  ngOnInit(): void {
    const initial = this.initial();
    this.values.set({
      ...initial,
      email_jsonb: initial.email_jsonb.length > 0 ? [...initial.email_jsonb] : [newEmailRow()],
      phone_jsonb: initial.phone_jsonb.length > 0 ? [...initial.phone_jsonb] : [newPhoneRow()],
      has_newsletter: initial.has_newsletter ?? false,
    });
    void this.loadOptions(initial.company_id);
  }

  protected setText(
    field: 'first_name' | 'last_name' | 'title' | 'linkedin_url' | 'background',
    event: Event,
  ): void {
    const value = inputValue(event);
    this.values.update((current) => ({ ...current, [field]: value }));
  }

  protected setGender(gender: string): void {
    this.values.update((current) => ({ ...current, gender }));
  }

  protected setNewsletter(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.values.update((current) => ({ ...current, has_newsletter: checked }));
  }

  protected chooseSales(value: string | null): void {
    const salesId = value === null || value === '' ? null : Number(value);
    this.values.update((current) => ({ ...current, sales_id: salesId }));
  }

  protected chooseCompany(companyId: number | null): void {
    const label = this.companyOptions().find((option) => option.value === companyId)?.label;
    this.companyLabel.set(companyId === null ? null : (label ?? this.companyLabel()));
    this.values.update((current) => ({ ...current, company_id: companyId }));
  }

  protected searchCompanies(text: string): void {
    void this.run(async () => {
      const rows = await this.api.searchCompanies(text);
      this.companyOptions.set(rows.map((row) => ({ value: row.id, label: row.name })));
    });
  }

  protected setEmail(index: number, event: Event): void {
    const email = inputValue(event);
    this.values.update((current) => ({
      ...current,
      email_jsonb: current.email_jsonb.map((row, i) => (i === index ? { ...row, email } : row)),
    }));
  }

  protected setEmailType(index: number, type: string): void {
    this.values.update((current) => ({
      ...current,
      email_jsonb: current.email_jsonb.map((row, i) => (i === index ? { ...row, type } : row)),
    }));
  }

  protected setPhone(index: number, event: Event): void {
    const number = inputValue(event);
    this.values.update((current) => ({
      ...current,
      phone_jsonb: current.phone_jsonb.map((row, i) => (i === index ? { ...row, number } : row)),
    }));
  }

  protected setPhoneType(index: number, type: string): void {
    this.values.update((current) => ({
      ...current,
      phone_jsonb: current.phone_jsonb.map((row, i) => (i === index ? { ...row, type } : row)),
    }));
  }

  protected addEmail(): void {
    this.values.update((current) => ({
      ...current,
      email_jsonb: [...current.email_jsonb, newEmailRow()],
    }));
  }

  protected removeEmail(index: number): void {
    this.values.update((current) => ({
      ...current,
      email_jsonb: current.email_jsonb.filter((_, i) => i !== index),
    }));
  }

  protected addPhone(): void {
    this.values.update((current) => ({
      ...current,
      phone_jsonb: [...current.phone_jsonb, newPhoneRow()],
    }));
  }

  protected removePhone(index: number): void {
    this.values.update((current) => ({
      ...current,
      phone_jsonb: current.phone_jsonb.filter((_, i) => i !== index),
    }));
  }

  /** Leaving an email field (or pasting one) fills empty names from the address. */
  protected suggestNamesFrom(email: string | null | undefined): void {
    const current = this.values();
    const names = namesFromEmail(email, {
      first_name: current.first_name,
      last_name: current.last_name,
    });
    if (names) this.values.update((state) => ({ ...state, ...names }));
  }

  protected onEmailBlur(index: number): void {
    this.suggestNamesFrom(this.values().email_jsonb[index]?.email);
  }

  protected onEmailPaste(event: ClipboardEvent): void {
    this.suggestNamesFrom(event.clipboardData?.getData('text/plain') ?? '');
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.attempted.set(true);
    const check = checkContactForm(this.values());
    if (check.valid) this.submitted.emit(toSubmission(this.values()));
  }

  private async loadOptions(companyId: number | null): Promise<void> {
    await this.run(async () => {
      const [sales, companies] = await Promise.all([
        this.api.activeSales(),
        this.api.companiesByIds(companyId === null ? [] : [companyId]),
      ]);
      this.salesList.set(sales);
      this.companyLabel.set(companies[0]?.name ?? null);
    });
  }

  private async run(task: () => Promise<void>): Promise<void> {
    try {
      await task();
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
