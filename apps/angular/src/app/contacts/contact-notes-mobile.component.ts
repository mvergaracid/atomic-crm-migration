import { Component, input, output, signal } from '@angular/core';
import { ContactNoteCreateSheetComponent } from './contact-note-create-sheet.component';
import { ContactNotesComponent } from './contact-notes.component';
import { ContactSummary } from './contact.model';

/**
 * Notes tab of the mobile contact page: the paged list without the form. The empty state offers
 * "Add note", which opens the note sheet; a saved note reloads the list and the contact.
 */
@Component({
  selector: 'app-contact-notes-mobile',
  imports: [ContactNoteCreateSheetComponent, ContactNotesComponent],
  template: `
    <app-contact-notes
      [contact]="contact()"
      [mobile]="true"
      [refreshKey]="refreshKey()"
      (addNote)="sheetOpen.set(true)"
      (changed)="changed.emit()"
    />

    @if (sheetOpen()) {
      <app-contact-note-create-sheet
        [contact]="contact()"
        (closed)="sheetOpen.set(false)"
        (created)="onCreated()"
      />
    }
  `,
})
export class ContactNotesMobileComponent {
  readonly contact = input.required<ContactSummary>();
  /** Emitted after a note was saved, so the page reloads the contact. */
  readonly changed = output<void>();

  protected readonly sheetOpen = signal(false);
  protected readonly refreshKey = signal(0);

  protected onCreated(): void {
    this.sheetOpen.set(false);
    this.refreshKey.update((key) => key + 1);
    this.changed.emit();
  }
}
