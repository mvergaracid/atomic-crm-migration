import { Component, effect, inject, input, output, signal } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { ToastService } from '../core/toast.service';
import { ModalComponent } from '../shared/modal.component';
import { ContactDeleteService } from './contact-delete.service';
import { ContactFormComponent, ContactFormValues } from './contact-form.component';
import { toFormValues } from './contact-form-values';
import { ContactSheetsService } from './contact-sheets.service';
import { ContactSummary } from './contact.model';
import { ContactsApiService } from './contacts-api.service';

interface EditView {
  contact: ContactSummary;
  initial: ContactFormValues;
}

/**
 * Mobile edit sheet, opened from the contact page. Save closes nothing itself: it emits `saved`
 * so the page can close the sheet and reload. Delete (in the header menu) closes the sheet and
 * deletes with Undo, then goes back to the list.
 */
@Component({
  selector: 'app-contact-edit-sheet',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, ContactFormComponent, ModalComponent],
  template: `
    <app-modal labelledBy="contact-edit-sheet-title" (closed)="closed.emit()">
      <div class="contact-edit-sheet-header">
        <h2 id="contact-edit-sheet-title">Edit contact</h2>
        <button type="button" aria-label="Open menu" [cdkMenuTriggerFor]="menu">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <circle cx="10" cy="4" r="1.5" fill="currentColor" />
            <circle cx="10" cy="10" r="1.5" fill="currentColor" />
            <circle cx="10" cy="16" r="1.5" fill="currentColor" />
          </svg>
        </button>
        <ng-template #menu>
          <div cdkMenu class="contact-edit-sheet-menu">
            <button type="button" cdkMenuItem (cdkMenuItemTriggered)="remove()">Delete</button>
          </div>
        </ng-template>
      </div>
      @if (view(); as current) {
        <app-contact-form
          [initial]="current.initial"
          [avatar]="current.contact.avatar"
          (submitted)="save($event)"
          (cancelled)="closed.emit()"
        />
      }
    </app-modal>
  `,
  styles: `
    .contact-edit-sheet-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .contact-edit-sheet-header h2 {
      margin: 0;
      font-size: 1.25rem;
    }

    .contact-edit-sheet-menu {
      display: flex;
      flex-direction: column;
      background: #ffffff;
      border: 1px solid #d4d4d8;
      border-radius: 0.375rem;
      padding: 0.25rem;
    }

    .contact-edit-sheet-menu [cdkMenuItem] {
      padding: 0.375rem 0.5rem;
      border: none;
      background: none;
      text-align: left;
      cursor: pointer;
    }
  `,
})
export class ContactEditSheetComponent {
  readonly contactId = input.required<number>();
  readonly closed = output<void>();
  readonly saved = output<void>();

  private readonly api = inject(ContactsApiService);
  private readonly sheets = inject(ContactSheetsService);
  private readonly deletion = inject(ContactDeleteService);
  private readonly toast = inject(ToastService);

  protected readonly view = signal<EditView | null>(null);

  constructor() {
    effect(() => {
      const id = this.contactId();
      void this.load(id);
    });
  }

  protected remove(): void {
    this.closed.emit();
    this.deletion.deleteWithUndo(this.contactId(), true);
  }

  protected async save(values: ContactFormValues): Promise<void> {
    const current = this.view();
    if (!current) return;
    if (await this.sheets.saveEdit(current.contact, values)) this.saved.emit();
  }

  private async load(id: number): Promise<void> {
    try {
      const contact = await this.api.getSummary(id);
      this.view.set({ contact, initial: toFormValues(contact) });
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
