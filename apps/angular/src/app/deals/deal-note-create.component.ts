import { Component, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { DealNotesApiService } from './deal-notes-api.service';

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
 * Form above the notes of a deal. The note is saved with the signed-in user and the chosen date
 * (now by default). Attachments are uploaded before the note is saved. Saving never updates the deal.
 */
@Component({
  selector: 'app-deal-note-create',
  template: `
    <div class="note-create">
      <textarea
        placeholder="Add a note"
        rows="2"
        [value]="text()"
        (input)="text.set(valueOf($event))"
      ></textarea>

      @if (optionsShown()) {
        <label for="deal-note-date">Date</label>
        <input
          id="deal-note-date"
          type="datetime-local"
          [value]="date()"
          (input)="date.set(valueOf($event))"
        />
        <label for="deal-note-attachments">Attachments</label>
        <input
          id="deal-note-attachments"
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
export class DealNoteCreateComponent {
  readonly dealId = input.required<number>();
  /** Emitted after a note is saved, so the notes list reloads its first page. */
  readonly created = output<void>();

  private readonly api = inject(DealNotesApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  protected readonly valueOf = valueOf;
  protected readonly text = signal('');
  protected readonly date = signal(getCurrentDate());
  protected readonly files = signal<File[]>([]);
  protected readonly optionsShown = signal(false);
  protected readonly error = signal<string | null>(null);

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

      const attachments = await Promise.all(files.map((file) => this.api.uploadAttachment(file)));
      await this.api.create({
        deal_id: this.dealId(),
        sales_id: identity.id,
        text,
        date: new Date(this.date() || getCurrentDate()).toISOString(),
        ...(attachments.length > 0 ? { attachments } : {}),
      });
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
    this.date.set(getCurrentDate());
    this.files.set([]);
    const input = this.fileInput();
    if (input) input.nativeElement.value = '';
  }
}
