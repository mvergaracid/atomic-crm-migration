import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ModalComponent } from '../shared/modal.component';
import { ToastService } from '../core/toast.service';
import { DealCardComponent } from './deal-card.component';
import { Deal } from './deal.model';
import { DealsApiService } from './deals-api.service';
import { DealsBoardStore } from './deals-board.store';
import { getRelativeTimeString } from './deal-utils';

interface ArchivedGroup {
  key: string;
  label: string;
  deals: Deal[];
}

/**
 * Archived deals, grouped by the day they were archived (most recent first). The button only
 * appears when there is at least one archived deal; the list reloads whenever the board does.
 */
@Component({
  selector: 'app-deal-archived-list',
  imports: [ModalComponent, DealCardComponent],
  template: `
    @if (archived().length > 0) {
      <button type="button" (click)="open.set(true)">View archived deals</button>
    }
    @if (open()) {
      <app-modal labelledBy="archived-title" (closed)="close()">
        <h2 id="archived-title">Archived Deals</h2>
        @for (group of groups(); track group.key) {
          <h4>{{ group.label }}</h4>
          @for (deal of group.deals; track deal.id) {
            <div class="archived-card" (click)="close()">
              <app-deal-card
                [deal]="deal"
                [companyName]="companyName(deal)"
                [draggable]="false"
              />
            </div>
          }
        }
      </app-modal>
    }
  `,
})
export class DealArchivedListComponent {
  private readonly api = inject(DealsApiService);
  private readonly store = inject(DealsBoardStore);
  private readonly toast = inject(ToastService);

  protected readonly archived = signal<Deal[]>([]);
  protected readonly companyNames = signal<ReadonlyMap<number, string>>(new Map());
  protected readonly open = signal(false);

  protected readonly groups = computed<ArchivedGroup[]>(() => {
    const byDay = new Map<string, Deal[]>();
    for (const deal of this.archived()) {
      if (!deal.archived_at) continue;
      const key = new Date(deal.archived_at).toDateString();
      byDay.set(key, [...(byDay.get(key) ?? []), deal]);
    }
    return [...byDay].map(([key, deals]) => ({
      key,
      label: getRelativeTimeString(key, 'en'),
      deals,
    }));
  });

  constructor() {
    effect(() => {
      this.store.version();
      untracked(() => void this.load());
    });
  }

  protected close(): void {
    this.open.set(false);
  }

  protected companyName(deal: Deal): string | undefined {
    return deal.company_id === null ? undefined : this.companyNames().get(deal.company_id);
  }

  private async load(): Promise<void> {
    try {
      const rows = await this.api.listArchived();
      const ids = [
        ...new Set(rows.map((row) => row.company_id).filter((id): id is number => id !== null)),
      ];
      this.companyNames.set(await this.api.companyNames(ids));
      this.archived.set(rows);
      if (rows.length === 0) this.close();
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
