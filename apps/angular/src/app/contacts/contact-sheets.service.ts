import { Injectable, inject, signal } from '@angular/core';
import { ToastService } from '../core/toast.service';
import { cleanupContactForCreate, cleanupContactForEdit, newEmailRow, newPhoneRow } from './contact-model';
import { ContactFormValues } from './contact-form.component';
import { changedFields } from './contact-form-values';
import { Contact } from './contact.model';
import { ContactsApiService } from './contacts-api.service';

/** Values of a new contact before the user types anything (R-03). */
export function newContactFormValues(
  salesId: number | null,
  overrides: Partial<ContactFormValues> = {},
): ContactFormValues {
  return {
    gender: 'male',
    first_name: null,
    last_name: null,
    title: null,
    company_id: null,
    email_jsonb: [newEmailRow()],
    phone_jsonb: [newPhoneRow()],
    linkedin_url: null,
    background: null,
    has_newsletter: false,
    sales_id: salesId,
    ...overrides,
  };
}

/**
 * Open state of the mobile create sheet and the create action shared by the create page and the
 * sheet. The sheet is opened from the create menu and from the empty contact list.
 */
@Injectable({ providedIn: 'root' })
export class ContactSheetsService {
  private readonly api = inject(ContactsApiService);
  private readonly toast = inject(ToastService);

  readonly createOpen = signal(false);
  readonly createDefaults = signal<Partial<ContactFormValues>>({});

  openCreate(defaults: Partial<ContactFormValues> = {}): void {
    this.createDefaults.set(defaults);
    this.createOpen.set(true);
  }

  closeCreate(): void {
    this.createOpen.set(false);
  }

  /**
   * Saves the edit of a loaded contact: only the fields that changed reach the table (PATCH).
   * Returns false after a toast with the error. Saving is immediate, with no Undo.
   */
  async saveEdit(loaded: Contact, values: ContactFormValues): Promise<boolean> {
    try {
      const patch = changedFields(loaded, cleanupContactForEdit(values));
      if (Object.keys(patch).length > 0) await this.api.update(loaded.id, patch);
      this.toast.show('Element updated');
      return true;
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
      return false;
    }
  }

  /**
   * Saves a new contact with the cleaning of R-04 and R-05 (dates from the browser clock, empty
   * tags, empty rows dropped). Returns the new id, or null after a toast with the error.
   */
  async createContact(values: ContactFormValues): Promise<number | null> {
    try {
      const created = await this.api.create(cleanupContactForCreate(values));
      this.toast.show('Element created');
      return created.id;
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
      return null;
    }
  }
}
