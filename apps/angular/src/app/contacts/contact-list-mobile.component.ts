import {
  Component,
  ElementRef,
  OnInit,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { ModalComponent } from '../shared/modal.component';
import { ContactEmptyComponent } from './contact-empty.component';
import { ContactFilterSummaryComponent } from './contact-filter-summary.component';
import { ContactListFilterComponent } from './contact-list-filter.component';
import { dropSearch, serializeListParams } from './contact-list-filters';
import { ContactListStore } from './contact-list.store';
import { ContactRowMobileComponent } from './contact-row-mobile.component';

/**
 * Mobile contact list: a header with "Add filter", the active filters, and a list that loads the
 * next page of 25 when its end scrolls into view. There is no name search on mobile.
 */
@Component({
  selector: 'app-contact-list-mobile',
  imports: [
    ContactEmptyComponent,
    ContactFilterSummaryComponent,
    ContactListFilterComponent,
    ContactRowMobileComponent,
    ModalComponent,
  ],
  template: `
    <section class="contact-list-mobile">
      <header class="mobile-header">
        <h1>Contacts</h1>
        <button type="button" aria-label="Add filter" (click)="filterOpen.set(true)">Add filter</button>
      </header>
      <app-contact-filter-summary />

      @let rows = store.visibleRows();
      @if (rows !== null) {
        @if (rows.length === 0 && !store.hasFilters()) {
          <app-contact-empty />
        } @else {
          <div class="contact-list">
            @for (contact of rows; track contact.id) {
              <app-contact-row-mobile [contact]="contact" />
            } @empty {
              <div>No contacts found</div>
            }
          </div>
          <div #sentinel class="scroll-sentinel"></div>
        }
      }

      @if (filterOpen()) {
        <app-modal labelledBy="contact-mobile-filter-title" (closed)="filterOpen.set(false)">
          <h2 id="contact-mobile-filter-title">Add filter</h2>
          <app-contact-list-filter [withSearch]="false" />
        </app-modal>
      }
    </section>
  `,
  styleUrl: './contacts.css',
})
export class ContactListMobileComponent implements OnInit {
  protected readonly store = inject(ContactListStore);
  private readonly router = inject(Router);

  protected readonly filterOpen = signal(false);
  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('sentinel');

  constructor() {
    effect((onCleanup) => {
      const element = this.sentinel()?.nativeElement;
      if (!element) return;
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void this.store.loadMore();
      });
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    });
  }

  /**
   * The mobile list has no name search and always starts at page 1, so a q (or page) in the URL
   * is replaced by the same list without it; the other filters are kept.
   */
  ngOnInit(): void {
    const filter = this.store.filter();
    if (filter['q'] === undefined && this.store.page() === 1) return;
    void this.router.navigate(['/contacts'], {
      queryParams: serializeListParams({
        filter: dropSearch(filter),
        sort: this.store.sort().field,
        order: this.store.sort().order,
        page: 1,
      }),
      replaceUrl: true,
    });
  }
}
