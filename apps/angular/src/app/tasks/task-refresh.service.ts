import { Injectable, signal } from '@angular/core';

/** Every task list re-fetches when `version` changes; bump() is called after a mutation. */
@Injectable({ providedIn: 'root' })
export class TaskRefreshService {
  readonly version = signal(0);

  bump(): void {
    this.version.update((current) => current + 1);
  }
}
