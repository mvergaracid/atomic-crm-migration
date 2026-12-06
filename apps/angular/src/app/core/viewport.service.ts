import { Injectable, signal } from '@angular/core';

const MOBILE_BREAKPOINT_PX = 768;
const MOBILE_MEDIA_QUERY = '(max-width: 767px)';

/** Mobile when the window is narrower than the breakpoint (same as src/hooks/use-mobile.ts). */
@Injectable({ providedIn: 'root' })
export class ViewportService {
  readonly isMobile = signal(window.innerWidth < MOBILE_BREAKPOINT_PX);

  constructor() {
    const query = window.matchMedia(MOBILE_MEDIA_QUERY);
    query.addEventListener('change', () => {
      this.isMobile.set(window.innerWidth < MOBILE_BREAKPOINT_PX);
    });
  }
}
