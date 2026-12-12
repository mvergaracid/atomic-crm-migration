import { Component, inject, signal } from '@angular/core';
import { DealsApiService } from '../deals/deals-api.service';
import { ViewportService } from '../core/viewport.service';
import { DealsChartComponent } from './deals-chart.component';
import { TasksPanelComponent } from './tasks-panel.component';

@Component({
  selector: 'app-dashboard-page',
  imports: [TasksPanelComponent, DealsChartComponent],
  template: `
    @if (viewport.isMobile()) {
      <h1>Dashboard</h1>
    } @else {
      <div class="dashboard-grid">
        <div class="dashboard-main">
          @if (hasDeals()) {
            <app-deals-chart />
          }
          <h2>Latest Activity</h2>
        </div>
        <app-tasks-panel />
      </div>
    }
  `,
  styles: `
    .dashboard-grid {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
      gap: 1.5rem;
      align-items: start;
    }
    .dashboard-main { display: flex; flex-direction: column; gap: 1.5rem; min-width: 0; }
  `,
})
export class DashboardPage {
  protected readonly viewport = inject(ViewportService);
  private readonly api = inject(DealsApiService);

  protected readonly hasDeals = signal(false);

  constructor() {
    void this.loadHasDeals();
  }

  private async loadHasDeals(): Promise<void> {
    try {
      this.hasDeals.set((await this.api.countAll()) > 0);
    } catch {
      // Without the count the chart stays hidden; the rest of the dashboard still renders.
      this.hasDeals.set(false);
    }
  }
}
