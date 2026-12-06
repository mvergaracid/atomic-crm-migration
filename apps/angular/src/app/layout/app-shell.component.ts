import { Component, inject } from '@angular/core';
import { DesktopLayout } from './desktop-layout.component';
import { MobileLayout } from './mobile-layout.component';
import { ViewportService } from '../core/viewport.service';
import { ToastOutletComponent } from '../core/toast-outlet.component';

/** Picks the desktop or the mobile layout from the viewport; child routes render inside it. */
@Component({
  selector: 'app-shell',
  imports: [DesktopLayout, MobileLayout, ToastOutletComponent],
  template: `
    <app-toast-outlet />
    @if (viewport.isMobile()) {
      <app-mobile-layout />
    } @else {
      <app-desktop-layout />
    }
  `,
})
export class AppShell {
  protected readonly viewport = inject(ViewportService);
}
