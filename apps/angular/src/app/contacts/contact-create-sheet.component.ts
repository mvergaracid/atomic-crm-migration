import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ModalComponent } from '../shared/modal.component';
import { ContactFormComponent, ContactFormValues } from './contact-form.component';
import { ContactSheetsService, newContactFormValues } from './contact-sheets.service';

/**
 * Mobile create sheet: the same form as the create page, in a dialog. The caller's defaults
 * override the page defaults. Saving closes the sheet and opens the new contact.
 */
@Component({
  selector: 'app-contact-create-sheet',
  imports: [ContactFormComponent, ModalComponent],
  template: `
    @if (sheets.createOpen() && auth.identity()) {
      <app-modal labelledBy="contact-create-sheet-title" (closed)="close()">
        <h2 id="contact-create-sheet-title">New Contact</h2>
        <app-contact-form
          [initial]="initial()"
          (submitted)="create($event)"
          (cancelled)="close()"
        />
      </app-modal>
    }
  `,
})
export class ContactCreateSheetComponent {
  protected readonly auth = inject(AuthService);
  protected readonly sheets = inject(ContactSheetsService);
  private readonly router = inject(Router);

  protected readonly initial = computed(() =>
    newContactFormValues(this.auth.identity()?.id ?? null, this.sheets.createDefaults()),
  );

  protected close(): void {
    this.sheets.closeCreate();
  }

  protected async create(values: ContactFormValues): Promise<void> {
    const id = await this.sheets.createContact(values);
    if (id === null) return;
    this.sheets.closeCreate();
    await this.router.navigate(['/contacts', id, 'show']);
  }
}
