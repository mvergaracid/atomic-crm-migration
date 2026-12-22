import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { StatusDotComponent } from '../shared/status-dot.component';
import { ContactNote, ContactSummary } from './contact.model';
import { ContactNoteCreateComponent } from './contact-note-create.component';
import { ContactNotesApiService } from './contact-notes-api.service';
import { formatRelativeDate } from './contact-row.component';
import { ContactsApiService } from './contacts-api.service';

const NOTES_PAGE_SIZE = 25;

/**
 * Notes of a contact, newest first, 25 per page; the next page loads when the end of the list scrolls
 * into view. On the desktop page the note form sits above the list. In `mobile` mode there is no form:
 * an empty list says "No notes yet" and offers `addNote` (the sheet is opened by the mobile page).
 */
@Component({
  selector: 'app-contact-notes',
  imports: [ContactNoteCreateComponent, StatusDotComponent],
  template: `
    @if (!mobile()) {
      <app-contact-note-create [contact]="contact()" (created)="onCreated()" />
    }

    @for (note of notes(); track note.id) {
      <article class="note">
        <p class="note-author">{{ authorLine(note) }}</p>
        <app-status-dot [status]="note.status" />
        <p class="note-date">{{ relativeDate(note) }}</p>
        <p class="note-text">{{ note.text }}</p>
      </article>
    }

    @if (mobile() && loaded() && notes().length === 0) {
      <p>No notes yet</p>
      <button type="button" (click)="addNote.emit()">Add note</button>
    }

    <div class="notes-sentinel" #sentinel></div>
  `,
  styles: `
    .note {
      padding: 0.75rem 0;
      border-bottom: 1px solid #e5e7eb;
    }

    .note-author {
      font-weight: 600;
    }

    .note-date {
      color: #6b7280;
      font-size: 0.875rem;
    }

    .note-text {
      white-space: pre-line;
    }
  `,
})
export class ContactNotesComponent implements AfterViewInit {
  readonly contact = input.required<ContactSummary>();
  readonly mobile = input(false);
  /** Changing it reloads the list from the first page (used after a note saved from a sheet). */
  readonly refreshKey = input(0);
  /** Emitted after a note was saved, so the page reloads the contact too. */
  readonly changed = output<void>();
  readonly addNote = output<void>();

  private readonly notesApi = inject(ContactNotesApiService);
  private readonly contactsApi = inject(ContactsApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly sentinel = viewChild.required<ElementRef<HTMLElement>>('sentinel');

  protected readonly notes = signal<ContactNote[]>([]);
  protected readonly loaded = signal(false);
  /** Sales id to 'First Last', for the authors of the loaded notes. */
  private readonly authors = signal<ReadonlyMap<number, string>>(new Map());

  private readonly contactId = computed(() => this.contact().id);
  private observer: IntersectionObserver | null = null;
  private generation = 0;
  private nextPage = 0;
  private hasMore = true;
  private loading = false;

  constructor() {
    effect(() => {
      const contactId = this.contactId();
      this.refreshKey();
      untracked(() => void this.restart(contactId));
    });
  }

  ngAfterViewInit(): void {
    this.observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void this.loadPage(this.contactId());
    });
    this.destroyRef.onDestroy(() => this.observer?.disconnect());
    this.observeSentinel();
  }

  /** Reloads from the first page after a note was saved. */
  protected onCreated(): void {
    void this.restart(this.contactId());
    this.changed.emit();
  }

  protected authorLine(note: ContactNote): string {
    if (note.sales_id !== null && note.sales_id === this.auth.identity()?.id) {
      return 'You added a note';
    }
    const name = (note.sales_id !== null ? this.authors().get(note.sales_id) : undefined) ?? '';
    return `${name} added a note`.trim();
  }

  protected relativeDate(note: ContactNote): string {
    return note.date ? formatRelativeDate(new Date(note.date)) : '';
  }

  /** Observing again makes the observer report the sentinel's current position. */
  private observeSentinel(): void {
    const element = this.sentinel().nativeElement;
    this.observer?.unobserve(element);
    this.observer?.observe(element);
  }

  private async restart(contactId: number): Promise<void> {
    this.generation += 1;
    this.notes.set([]);
    this.loaded.set(false);
    this.nextPage = 0;
    this.hasMore = true;
    this.loading = false;
    await this.loadPage(contactId);
  }

  private async loadPage(contactId: number): Promise<void> {
    if (this.loading || !this.hasMore) return;
    const generation = this.generation;
    this.loading = true;
    try {
      const page = await this.notesApi.page(contactId, this.nextPage);
      await this.loadAuthors(page);
      if (generation !== this.generation) return;
      this.notes.update((list) => [...list, ...page]);
      this.nextPage += 1;
      this.hasMore = page.length === NOTES_PAGE_SIZE;
      this.loaded.set(true);
    } catch (error: unknown) {
      if (generation === this.generation) {
        this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
      }
      return;
    } finally {
      if (generation === this.generation) this.loading = false;
    }
    afterNextRender(() => this.observeSentinel(), { injector: this.injector });
  }

  private async loadAuthors(page: ContactNote[]): Promise<void> {
    const known = this.authors();
    const missing = [
      ...new Set(
        page
          .map((note) => note.sales_id)
          .filter((id): id is number => id !== null && !known.has(id)),
      ),
    ];
    if (missing.length === 0) return;
    const people = await this.contactsApi.salesByIds(missing);
    this.authors.set(
      new Map([
        ...known,
        ...people.map((person) => [person.id, `${person.first_name} ${person.last_name}`] as const),
      ]),
    );
  }
}
