import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { ConfigurationService } from '../core/configuration.service';
import { DealDropService } from './deal-drop.service';
import { Deal } from './deal.model';
import { formatCompactAmount, formatDealCategories } from './deal-utils';

/**
 * Deal card: company and name on the first line, amount and categories below. Draggable cards
 * are keyboard-focusable buttons (Space lifts and drops, arrows move, Escape cancels); a click
 * opens the deal page.
 */
@Component({
  selector: 'app-deal-card',
  styleUrl: './deals.css',
  template: `
    <div
      class="deal-card"
      [class.lifted]="lifted()"
      [attr.role]="draggable() ? 'button' : null"
      [attr.tabindex]="draggable() ? 0 : null"
      (click)="open()"
      (keydown)="onKeydown($event)"
      (blur)="onBlur()"
    >
      <p class="deal-card-title">@if (deal().company_id !== null) {<span>{{ companyName() ?? '' }} - </span>}{{ deal().name }}</p>
      <p class="deal-card-meta">{{ meta() }}</p>
    </div>
  `,
})
export class DealCardComponent {
  private readonly router = inject(Router);
  private readonly configuration = inject(ConfigurationService);
  private readonly drop = inject(DealDropService);

  readonly deal = input.required<Deal>();
  readonly companyName = input<string | undefined>(undefined);
  readonly draggable = input(true);
  /** Column key (stage value) and visual position in that column, used by the keyboard drag. */
  readonly columnKey = input('');
  readonly position = input(0);

  protected readonly lifted = computed(() => this.drop.drag()?.dealId === this.deal().id);

  protected readonly meta = computed(() => {
    const deal = this.deal();
    const amount = deal.amount !== null ? formatCompactAmount(deal.amount, this.configuration.currency()) : '';
    const separator = deal.amount !== null && deal.categories?.length ? ', ' : '';
    const categories = formatDealCategories(this.configuration.dealCategories(), deal.categories);
    return `${amount}${separator}${categories}`;
  });

  protected open(): void {
    if (this.drop.isClickSuppressed()) return;
    void this.router.navigate(['/deals', this.deal().id, 'show']);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.draggable()) return;
    this.drop.handleKey(event, {
      dealId: this.deal().id,
      stage: this.columnKey(),
      index: this.position(),
    });
  }

  protected onBlur(): void {
    if (!this.draggable()) return;
    this.drop.cancelDrag(this.deal().id);
  }
}
