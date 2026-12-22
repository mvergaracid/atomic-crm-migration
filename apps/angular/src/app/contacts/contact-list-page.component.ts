import { Component, DestroyRef, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ViewportService } from '../core/viewport.service';
import { ContactBulkToolbarComponent } from './contact-bulk-toolbar.component';
import { ContactImportDialogComponent } from './import/contact-import-dialog.component';
import { ContactEmptyComponent } from './contact-empty.component';
import { ContactListFilterComponent } from './contact-list-filter.component';
import { ContactListMobileComponent } from './contact-list-mobile.component';
import { ContactListToolbarComponent } from './contact-list-toolbar.component';
import { LIST_PER_PAGE, ListQueryParams } from './contact-list-filters';
import { ContactListStore } from './contact-list.store';
import { ContactRowComponent } from './contact-row.component';

/**
 * Contact list: the desktop page (filter column, toolbar, rows, pagination) or the mobile list,
 * chosen by the viewport. The URL drives both.
 */
@Component({
  selector: 'app-contact-list-page',
  imports: [
    ContactBulkToolbarComponent,
    ContactEmptyComponent,
    ContactImportDialogComponent,
    ContactListFilterComponent,
    ContactListMobileComponent,
    ContactListToolbarComponent,
    ContactRowComponent,
  ],
  template: `
    @if (auth.identity()) {
      @if (viewport.isMobile()) {
        <app-contact-list-mobile />
      } @else {
        @if (store.importDialogOpen()) {
          <app-contact-import-dialog />
        }
        @let rows = store.visibleRows();
        @if (rows !== null) {
          @if (rows.length === 0 && !store.hasFilters()) {
            <app-contact-empty />
          } @else {
            <div class="contact-list-layout">
              <app-contact-list-filter />
              <section class="contact-list-page">
                <app-contact-list-toolbar />
                @if (store.selectedIds().size > 0) {
                  <app-contact-bulk-toolbar />
                }
                <div class="contact-list">
                  @for (contact of rows; track contact.id) {
                    <app-contact-row [contact]="contact" />
                  } @empty {
                    <div>No contacts found</div>
                  }
                </div>
                <nav class="pagination" aria-label="Pagination">
                  <span>{{ rangeText() }}</span>
                  <button
                    type="button"
                    aria-label="Go to previous page"
                    [disabled]="store.page() <= 1"
                    (click)="store.setPage(store.page() - 1)"
                  >
                    &lsaquo;
                  </button>
                  <button
                    type="button"
                    aria-label="Go to next page"
                    [disabled]="store.page() >= lastPage()"
                    (click)="store.setPage(store.page() + 1)"
                  >
                    &rsaquo;
                  </button>
                </nav>
              </section>
            </div>
          }
        }
      }
    }
  `,
  styleUrl: './contacts.css',
})
export class ContactListPage {
  protected readonly auth = inject(AuthService);
  protected readonly viewport = inject(ViewportService);
  protected readonly store = inject(ContactListStore);

  protected readonly lastPage = computed(() =>
    Math.max(1, Math.ceil(this.store.total() / LIST_PER_PAGE)),
  );

  protected readonly rangeText = computed(() => {
    const total = this.store.total();
    const from = (this.store.page() - 1) * LIST_PER_PAGE + 1;
    const to = Math.min(this.store.page() * LIST_PER_PAGE, total);
    return `${from}-${to} of ${total}`;
  });

  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((params) => this.store.applyUrl(toQueryParams(params)));
  }
}

function toQueryParams(params: ParamMap): ListQueryParams {
  return {
    filter: params.get('filter') ?? undefined,
    sort: params.get('sort') ?? undefined,
    order: params.get('order') ?? undefined,
    page: params.get('page') ?? undefined,
  };
}
