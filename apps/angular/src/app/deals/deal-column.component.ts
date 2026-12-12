import { Component, computed, inject, input } from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { LabeledValue } from '../core/default-configuration';
import { DealCardComponent } from './deal-card.component';
import { DealDropService } from './deal-drop.service';
import { Deal } from './deal.model';
import { DealsBoardStore } from './deals-board.store';
import { columnTotal, formatCompactAmount } from './deal-utils';
import { ConfigurationService } from '../core/configuration.service';

/** One stage column: header with the visible total, then the cards in index order. */
@Component({
  selector: 'app-deal-column',
  imports: [CdkDrag, CdkDropList, DealCardComponent],
  styleUrl: './deals.css',
  template: `
    <div class="deal-column">
      <div class="deal-column-header">
        <h3>{{ stage().label }}</h3>
        <p>{{ total() }}</p>
      </div>
      <div
        class="deal-column-cards"
        cdkDropList
        [cdkDropListData]="stage().value"
        (cdkDropListDropped)="onPointerDropped($event)"
      >
        @for (deal of deals(); track deal.id; let i = $index) {
          @if (dropPosition() === i) {
            <div class="drop-indicator"></div>
          }
          <app-deal-card
            cdkDrag
            [cdkDragData]="deal"
            (cdkDragEnded)="drop.markPointerDragEnded()"
            [deal]="deal"
            [companyName]="companyName(deal)"
            [columnKey]="stage().value"
            [position]="i"
          />
        }
        @if (dropPosition() === deals().length) {
          <div class="drop-indicator"></div>
        }
      </div>
    </div>
  `,
})
export class DealColumnComponent {
  private readonly store = inject(DealsBoardStore);
  private readonly configuration = inject(ConfigurationService);
  protected readonly drop = inject(DealDropService);

  readonly stage = input.required<LabeledValue>();
  readonly deals = input<Deal[]>([]);
  /** Position where the keyboard drag would drop the card in this column, or null. */
  readonly dropPosition = input<number | null>(null);

  protected readonly total = computed(() =>
    formatCompactAmount(columnTotal(this.deals()), this.configuration.currency()),
  );

  protected companyName(deal: Deal): string | undefined {
    return deal.company_id === null ? undefined : this.store.companyNames().get(deal.company_id);
  }

  /** Pointer drop: the container data is the column key, indexes are visual positions. */
  protected onPointerDropped(event: CdkDragDrop<string>): void {
    const source = { stage: event.previousContainer.data, index: event.previousIndex };
    const destination = event.isPointerOverContainer
      ? { stage: event.container.data, index: event.currentIndex }
      : null;
    void this.drop.drop(this.drop.columns(), source, destination);
  }
}
