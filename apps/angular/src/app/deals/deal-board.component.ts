import { Component, computed, inject } from '@angular/core';
import { CdkDropListGroup } from '@angular/cdk/drag-drop';
import { ConfigurationService } from '../core/configuration.service';
import { DealColumnComponent } from './deal-column.component';
import { DealDropService } from './deal-drop.service';
import { Deal } from './deal.model';
import { DealsBoardStore } from './deals-board.store';
import { getDealsByStage } from './deal-utils';

/** Kanban board: one column per configured stage, in configuration order. */
@Component({
  selector: 'app-deal-board',
  imports: [CdkDropListGroup, DealColumnComponent],
  styleUrl: './deals.css',
  template: `
    <div class="deal-board" cdkDropListGroup>
      @for (stage of stages(); track stage.value) {
        <app-deal-column
          [stage]="stage"
          [deals]="columns()[stage.value] ?? []"
          [dropPosition]="dropPositionFor(stage.value)"
        />
      }
    </div>
  `,
})
export class DealBoardComponent {
  private readonly store = inject(DealsBoardStore);
  private readonly configuration = inject(ConfigurationService);
  private readonly drop = inject(DealDropService);

  protected readonly stages = this.configuration.dealStages;

  private readonly visibleDeals = computed<Deal[]>(() => {
    const hidden = this.store.hiddenIds();
    return (this.store.deals() ?? []).filter((deal) => !hidden.has(deal.id));
  });

  protected readonly columns = computed<Record<string, Deal[]>>(
    () => this.store.localColumns() ?? getDealsByStage(this.visibleDeals(), this.stages()),
  );

  constructor() {
    this.drop.registerColumns(() => this.columns());
  }

  /** Drop position to draw in a column while a keyboard drag targets it. */
  protected dropPositionFor(stageKey: string): number | null {
    const current = this.drop.drag();
    return current && current.destStage === stageKey ? current.destIndex : null;
  }
}
