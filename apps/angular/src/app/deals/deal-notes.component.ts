import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { DealNote } from './deal.model';
import { DealNotesApiService } from './deal-notes-api.service';
import { DealsApiService } from './deals-api.service';

const NOTES_PAGE_SIZE = 25;

/**
 * Notes of a deal, newest first. Pages of 25 load as the end of the list scrolls into view.
 * Changing `refreshKey` (after a note is saved) reloads from the first page.
 */
@Component({
  selector: 'app-deal-notes',
  template: `
    @for (note of notes(); track note.id) {
      <article class="note">
        <p class="note-author">{{ authorLine(note) }}</p>
        <p class="note-date">{{ dateText(note) }}</p>
        <p class="note-text">{{ note.text }}</p>
        @for (attachment of note.attachments ?? []; track attachment.src) {
          <p><a [href]="attachment.src" target="_blank" rel="noopener">{{ attachment.title }}</a></p>
        }
      </article>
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
export class DealNotesComponent implements AfterViewInit {
  readonly dealId = input.required<number>();
  readonly refreshKey = input(0);

  private readonly api = inject(DealNotesApiService);
  private readonly dealsApi = inject(DealsApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly sentinel = viewChild.required<ElementRef<HTMLElement>>('sentinel');

  protected readonly notes = signal<DealNote[]>([]);
  /** Sales id to 'First Last', for the authors of the loaded notes. */
  private readonly authors = signal<ReadonlyMap<number, string>>(new Map());

  private observer: IntersectionObserver | null = null;
  private generation = 0;
  private nextPage = 0;
  private hasMore = true;
  private loading = false;

  constructor() {
    effect(() => {
      const dealId = this.dealId();
      this.refreshKey();
      untracked(() => void this.restart(dealId));
    });
  }

  ngAfterViewInit(): void {
    this.observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void this.loadPage(this.dealId());
    });
    this.destroyRef.onDestroy(() => this.observer?.disconnect());
    this.observeSentinel();
  }

  /**
   * Observing again makes the observer report the sentinel's current position, so a page that
   * leaves the sentinel on screen loads the next one (and a page that pushes it away does not).
   */
  private observeSentinel(): void {
    const element = this.sentinel().nativeElement;
    this.observer?.unobserve(element);
    this.observer?.observe(element);
  }

  protected authorLine(note: DealNote): string {
    if (note.sales_id !== null && note.sales_id === this.auth.identity()?.id) {
      return 'You added a note';
    }
    const name = (note.sales_id !== null ? this.authors().get(note.sales_id) : undefined) ?? '';
    return `${name} added a note`.trim();
  }

  protected dateText(note: DealNote): string {
    return note.date ? new Date(note.date).toLocaleString() : '';
  }

  private async restart(dealId: number): Promise<void> {
    this.generation += 1;
    this.notes.set([]);
    this.nextPage = 0;
    this.hasMore = true;
    this.loading = false;
    await this.loadPage(dealId);
  }

  private async loadPage(dealId: number): Promise<void> {
    if (this.loading || !this.hasMore) return;
    const generation = this.generation;
    this.loading = true;
    try {
      const page = await this.api.page(dealId, this.nextPage);
      await this.loadAuthors(page);
      if (generation !== this.generation) return;
      this.notes.update((list) => [...list, ...page]);
      this.nextPage += 1;
      this.hasMore = page.length === NOTES_PAGE_SIZE;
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

  private async loadAuthors(page: DealNote[]): Promise<void> {
    const known = this.authors();
    const missing = [
      ...new Set(
        page
          .map((note) => note.sales_id)
          .filter((id): id is number => id !== null && !known.has(id)),
      ),
    ];
    if (missing.length === 0) return;
    const people = await this.dealsApi.salesByIds(missing);
    this.authors.set(
      new Map([
        ...known,
        ...people.map((person) => [person.id, `${person.first_name} ${person.last_name}`] as const),
      ]),
    );
  }
}
