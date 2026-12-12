import { Component, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ConfigurationService } from '../core/configuration.service';
import { ViewportService } from '../core/viewport.service';
import { Deal } from '../deals/deal.model';
import { findDealLabel, formatCompactAmount, formatDealCategories } from '../deals/deal-utils';
import { CompaniesApiService, CompanySummary } from './companies-api.service';

type CompanyTab = 'activity' | 'contacts' | 'deals';

/** Minimal company page: name, tabs and the deals tab (desktop). */
@Component({
  selector: 'app-company-show-page',
  imports: [RouterLink],
  template: `
    @if (!viewport.isMobile() && company(); as current) {
      <section class="company-page">
        <h5>{{ current.name }}</h5>
        <div role="tablist">
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="tab() === 'activity'"
            (click)="tab.set('activity')"
          >Activity</button>
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="tab() === 'contacts'"
            (click)="tab.set('contacts')"
          >{{ contactsLabel(current.nb_contacts) }}</button>
          @if (current.nb_deals > 0) {
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="tab() === 'deals'"
              (click)="tab.set('deals')"
            >{{ dealsLabel(current.nb_deals) }}</button>
          }
        </div>

        @if (tab() === 'deals') {
          <ul class="company-deals">
            @for (deal of deals(); track deal.id) {
              <li>
                <a [routerLink]="['/deals', deal.id, 'show']">{{ deal.name }}</a>
                <div>{{ dealDetails(deal) }}</div>
              </li>
            }
          </ul>
        }
      </section>
    }
  `,
})
export class CompanyShowPage {
  protected readonly viewport = inject(ViewportService);
  private readonly api = inject(CompaniesApiService);
  private readonly configuration = inject(ConfigurationService);
  private readonly route = inject(ActivatedRoute);

  private readonly companyId = toSignal(
    this.route.paramMap.pipe(map((params) => Number(params.get('id')))),
    { requireSync: true },
  );

  protected readonly company = signal<CompanySummary | null>(null);
  protected readonly deals = signal<Deal[]>([]);
  protected readonly tab = signal<CompanyTab>('activity');

  constructor() {
    effect(() => {
      void this.load(this.companyId());
    });
  }

  protected contactsLabel(count: number): string {
    if (count === 0) return 'No contact';
    return count === 1 ? '1 contact' : `${count} contacts`;
  }

  protected dealsLabel(count: number): string {
    return count === 1 ? '1 deal' : `${count} deals`;
  }

  /** Second line of a deal: stage label, amount and categories, each only when present. */
  protected dealDetails(deal: Deal): string {
    const stage = findDealLabel(this.configuration.dealStages(), deal.stage) ?? deal.stage;
    const currency = this.configuration.currency();
    const amount = deal.amount != null ? `, ${formatCompactAmount(deal.amount, currency)}` : '';
    const categories = formatDealCategories(this.configuration.dealCategories(), deal.categories);
    return `${stage}${amount}${categories ? `, ${categories}` : ''}`;
  }

  /** On failure the page stays empty: the company cannot be shown without its summary. */
  private async load(id: number): Promise<void> {
    try {
      const summary = await this.api.getSummary(id);
      this.company.set(summary);
      this.deals.set(summary.nb_deals > 0 ? await this.api.dealsOf(id) : []);
    } catch {
      this.company.set(null);
      this.deals.set([]);
    }
  }
}
