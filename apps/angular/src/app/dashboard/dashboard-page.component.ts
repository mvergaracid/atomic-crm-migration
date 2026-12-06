import { Component, inject } from '@angular/core';
import { ViewportService } from '../core/viewport.service';
import { TasksPanelComponent } from './tasks-panel.component';

@Component({
  selector: 'app-dashboard-page',
  imports: [TasksPanelComponent],
  template: `
    @if (viewport.isMobile()) {
      <h1>Dashboard</h1>
    } @else {
      <app-tasks-panel />
    }
  `,
})
export class DashboardPage {
  protected readonly viewport = inject(ViewportService);
}
