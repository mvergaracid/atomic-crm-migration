import { Component, effect, inject, input, signal } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { ContactSummary } from './contact.model';
import { ContactsApiService } from './contacts-api.service';

const LONG_DATE = new Intl.DateTimeFormat('en', { year: 'numeric', month: 'long', day: 'numeric' });

/** Long English date ('March 4, 2019') in the browser's time zone, as formatLocalizedDate. */
function formatLongDate(value: string | null): string {
  return value ? LONG_DATE.format(new Date(value)) : '';
}

/**
 * Background text, the dates added and of last activity, and who follows the contact. Renders
 * under the "Background info" heading of the side panel. Port of ContactBackgroundInfo.tsx.
 */
@Component({
  selector: 'app-contact-background-info',
  template: `
    @if (contact().background; as background) {
      <div class="background-text">{{ background }}</div>
    }
    <p>Added on {{ addedOn() }}</p>
    <p>Last activity on {{ lastActivity() }}</p>
    <p>{{ followedBy() }}</p>
  `,
})
export class ContactBackgroundInfoComponent {
  readonly contact = input.required<ContactSummary>();

  private readonly api = inject(ContactsApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  /** Name of the salesperson who follows the contact, when it is not the signed-in user. */
  protected readonly followerName = signal<string | null>(null);

  constructor() {
    effect(() => {
      const salesId = this.contact().sales_id;
      if (salesId === null || salesId === this.auth.identity()?.id) {
        this.followerName.set(null);
        return;
      }
      void this.loadFollower(salesId);
    });
  }

  protected addedOn(): string {
    return formatLongDate(this.contact().first_seen);
  }

  protected lastActivity(): string {
    return formatLongDate(this.contact().last_seen);
  }

  protected followedBy(): string {
    const salesId = this.contact().sales_id;
    if (salesId !== null && salesId === this.auth.identity()?.id) return 'Followed by you';
    return `Followed by ${this.followerName() ?? ''}`;
  }

  private async loadFollower(salesId: number): Promise<void> {
    try {
      this.followerName.set(await this.api.salesName(salesId));
    } catch (error: unknown) {
      this.followerName.set(null);
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
