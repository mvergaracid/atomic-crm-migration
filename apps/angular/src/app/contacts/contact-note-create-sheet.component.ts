import { Component, computed, input, output } from '@angular/core';
import { ModalComponent } from '../shared/modal.component';
import { ContactNoteCreateComponent } from './contact-note-create.component';
import { ContactSummary } from './contact.model';

/**
 * Mobile note sheet: the note form in a dialog titled with the contact's name. The caller closes it
 * and reloads when `created` fires.
 */
@Component({
  selector: 'app-contact-note-create-sheet',
  imports: [ContactNoteCreateComponent, ModalComponent],
  template: `
    <app-modal labelledBy="contact-note-sheet-title" (closed)="closed.emit()">
      <h2 id="contact-note-sheet-title">{{ title() }}</h2>
      <app-contact-note-create [contact]="contact()" (created)="created.emit()" />
    </app-modal>
  `,
})
export class ContactNoteCreateSheetComponent {
  readonly contact = input.required<ContactSummary>();
  readonly closed = output<void>();
  readonly created = output<void>();

  protected readonly title = computed(
    () => `Create note for ${this.contact().first_name ?? ''} ${this.contact().last_name ?? ''}`.trim(),
  );
}
