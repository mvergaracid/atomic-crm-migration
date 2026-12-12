import { Component, OnInit, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastService } from '../core/toast.service';
import { ViewportService } from '../core/viewport.service';
import { DealArchivedListComponent } from './deal-archived-list.component';
import { DealBoardComponent } from './deal-board.component';
import { DealEmptyComponent } from './deal-empty.component';
import { DealsBoardStore } from './deals-board.store';
import { DealsToolbarComponent } from './deals-toolbar.component';

/**
 * Deals list page. Desktop only, as in React: on mobile it renders nothing. The child routes
 * (create, show, edit) render their dialogs over the board, which stays mounted underneath.
 */
@Component({
  selector: 'app-deals-page',
  imports: [
    RouterOutlet,
    DealArchivedListComponent,
    DealBoardComponent,
    DealEmptyComponent,
    DealsToolbarComponent,
  ],
  styleUrl: './deals.css',
  template: `
    @if (!viewport.isMobile()) {
      <section class="deals-page">
        <app-deals-toolbar />
        @if (store.deals() !== null) {
          @if (showEmptyState()) {
            <app-deal-empty />
          } @else {
            <app-deal-board />
            <app-deal-archived-list />
          }
        }
        <router-outlet />
      </section>
    }
  `,
})
export class DealsPage implements OnInit {
  protected readonly viewport = inject(ViewportService);
  protected readonly store = inject(DealsBoardStore);
  private readonly toast = inject(ToastService);

  /** No open deals and no filters: the empty state replaces the board (R-DEALS-86). */
  protected readonly showEmptyState = computed(() => {
    const deals = this.store.deals();
    return deals !== null && deals.length === 0 && !this.store.hasFilters();
  });

  ngOnInit(): void {
    if (this.viewport.isMobile()) return;
    void this.reload();
  }

  private async reload(): Promise<void> {
    try {
      await this.store.reload();
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
