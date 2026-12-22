import { Component, ElementRef, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { DealNotesApiService } from '../deals/deal-notes-api.service';
import { SelectComboboxComponent, SelectOption } from '../shared/select-combobox.component';
import { ConfigurationService } from '../core/configuration.service';
import { ContactNotesApiService } from './contact-notes-api.service';
import { ContactSummary } from './contact.model';
import { ContactsApiService } from './contacts-api.service';

const NOTE_REQUIRED_MESSAGE = 'A note or an attachment is required';

/** The browser's local time as 'yyyy-MM-ddTHH:mm', the value a datetime-local input takes. */
function getCurrentDate(now: Date = new Date()): string {
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

function valueOf(event: Event): string {
  return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
}

/**
 * Note form of a contact. Saving inserts the note (signed-in user, chosen date, optional status and
 * attachments), then sets the contact's last_seen to now, as the browser sees it, and the contact's
 * status when the note chose a new one (R-23). The database trigger handles last_seen on insert (R-22).
 */
@Component({
  selector: 'app-contact-note-create',
  imports: [SelectComboboxComponent],
  template: `
    <div class="note-create">
      <textarea
        placeholder="Add a note"
        aria-label="Add a note"
        rows="2"
        [value]="text()"
        (input)="text.set(valueOf($event))"
      ></textarea>

      @if (optionsShown()) {
        <app-select-combobox
          label="Status"
          [options]="statusOptions()"
          [value]="status()"
          [clearable]="true"
          (valueChange)="status.set($event)"
          (cleared)="status.set(null)"
        />
        <label for="contact-note-date">Date</label>
        <input
          id="contact-note-date"
          type="datetime-local"
          [value]="date()"
          (input)="date.set(valueOf($event))"
        />
        <label for="contact-note-attachments">Attachments</label>
        <input
          id="contact-note-attachments"
          #fileInput
          type="file"
          multiple
          (change)="files.set(selectedFiles(fileInput))"
        />
      } @else {
        <div class="note-options">
          <button type="button" (click)="optionsShown.set(true)">Show options</button>
          <span>(attach files, or change details)</span>
        </div>
      }

      @if (error(); as message) {
        <p class="note-error">{{ message }}</p>
      }

      <button type="button" (click)="submit()">Add this note</button>
    </div>
  `,
  styles: `
    .note-create {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin-bottom: 1rem;
    }

    textarea {
      width: 100%;
      resize: vertical;
    }

    .note-options {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      color: #6b7280;
      font-size: 0.875rem;
    }

    .note-error {
      color: #b91c1c;
      font-size: 0.875rem;
    }
  `,
})
export class ContactNoteCreateComponent implements OnInit {
  readonly contact = input.required<ContactSummary>();
  /** Emitted after a note is saved and the contact updated, so the page reloads. */
  readonly created = output<void>();

  private readonly notesApi = inject(ContactNotesApiService);
  private readonly dealNotesApi = inject(DealNotesApiService);
  private readonly contactsApi = inject(ContactsApiService);
  private readonly auth = inject(AuthService);
  private readonly configuration = inject(ConfigurationService);
  private readonly toast = inject(ToastService);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  protected readonly valueOf = valueOf;
  protected readonly statusOptions = computed<SelectOption[]>(() =>
    this.configuration.noteStatuses().map((status) => ({ value: status.value, label: status.label })),
  );
  protected readonly text = signal('');
  protected readonly status = signal<string | null>(null);
  protected readonly date = signal(getCurrentDate());
  protected readonly files = signal<File[]>([]);
  protected readonly optionsShown = signal(false);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.status.set(this.contact().status);
  }

  protected selectedFiles(input: HTMLInputElement): File[] {
    return Array.from(input.files ?? []);
  }

  protected async submit(): Promise<void> {
    const text = this.text();
    const files = this.files();
    if (text.trim() === '' && files.length === 0) {
      this.error.set(NOTE_REQUIRED_MESSAGE);
      return;
    }
    this.error.set(null);

    try {
      const identity = this.auth.identity();
      if (!identity) throw new Error('Not signed in');
      const contact = this.contact();
      const status = this.status();
      const attachments = await Promise.all(files.map((file) => this.dealNotesApi.uploadAttachment(file)));

      const note = await this.notesApi.create({
        contact_id: contact.id,
        sales_id: identity.id,
        text,
        date: new Date(this.date() || getCurrentDate()).toISOString(),
        ...(status ? { status } : {}),
        ...(attachments.length > 0 ? { attachments } : {}),
      });

      // R-23: last_seen is set from the browser clock without comparing; the status only when the note chose a new one.
      const statusChange = note.status && note.status !== contact.status ? { status: note.status } : {};
      await this.contactsApi.update(contact.id, { last_seen: new Date().toISOString(), ...statusChange });
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
      return;
    }

    this.reset();
    this.toast.show('Note added');
    this.created.emit();
  }

  private reset(): void {
    this.text.set('');
    this.status.set(this.contact().status);
    this.date.set(getCurrentDate());
    this.files.set([]);
    const input = this.fileInput();
    if (input) input.nativeElement.value = '';
  }
}
