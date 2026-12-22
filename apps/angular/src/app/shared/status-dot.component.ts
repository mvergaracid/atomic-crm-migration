import { Component, computed, inject, input } from '@angular/core';
import { ConfigurationService } from '../core/configuration.service';

/**
 * Colored dot of a note status, with its label in a tooltip. The label stays in the DOM (hidden with
 * opacity, not display) so it can be read, and it shows on hover. Nothing is rendered for an unknown
 * or empty status. Port of src/components/atomic-crm/misc/Status.tsx.
 */
@Component({
  selector: 'app-status-dot',
  template: `
    @if (note(); as current) {
      <span class="status-dot">
        <span class="status-circle" [style.background-color]="current.color"></span>
        <span class="status-tooltip">{{ current.label }}</span>
      </span>
    }
  `,
  styles: `
    .status-dot {
      position: relative;
      display: inline-flex;
      align-items: center;
    }

    .status-circle {
      display: inline-block;
      width: 0.6rem;
      height: 0.6rem;
      border-radius: 50%;
    }

    .status-tooltip {
      position: absolute;
      bottom: 100%;
      left: 50%;
      transform: translateX(-50%);
      padding: 0.125rem 0.375rem;
      border-radius: 0.25rem;
      background: #111827;
      color: #ffffff;
      font-size: 0.75rem;
      white-space: nowrap;
      opacity: 0;
      pointer-events: none;
    }

    .status-dot:hover .status-tooltip {
      opacity: 1;
    }
  `,
})
export class StatusDotComponent {
  readonly status = input<string | null | undefined>(null);

  private readonly configuration = inject(ConfigurationService);

  protected readonly note = computed(() => {
    const value = this.status();
    if (!value) return null;
    return this.configuration.noteStatuses().find((item) => item.value === value) ?? null;
  });
}
