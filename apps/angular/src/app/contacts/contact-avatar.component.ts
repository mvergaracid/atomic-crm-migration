import { Component, computed, input, signal } from '@angular/core';
import { Contact } from './contact.model';

/** The fields of a contact the avatar needs. */
export type AvatarContact = Pick<Contact, 'avatar' | 'first_name' | 'last_name'>;

/**
 * Round avatar of a contact: the image when there is one, the initials until the image has loaded
 * or when it failed. Renders nothing for a contact without avatar and without name.
 * Port of src/components/atomic-crm/contacts/Avatar.tsx.
 */
@Component({
  selector: 'app-contact-avatar',
  template: `
    @if (visible()) {
      <span class="contact-avatar" [style.width.px]="size()" [style.height.px]="size()">
        @if (showImage()) {
          <img
            class="contact-avatar-image"
            [src]="src()"
            alt=""
            (load)="markLoaded()"
            (error)="markFailed()"
          />
        }
        @if (!imageLoaded()) {
          <span class="contact-avatar-initials">{{ initials() }}</span>
        }
      </span>
    }
  `,
  styles: `
    .contact-avatar {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      border-radius: 50%;
      background: #e5e7eb;
      color: #374151;
      font-size: 0.75rem;
      font-weight: 600;
      flex-shrink: 0;
    }

    .contact-avatar-image {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `,
})
export class ContactAvatarComponent {
  readonly contact = input<AvatarContact | null>(null);
  readonly size = input<20 | 25 | 40>(40);

  /** The source that last loaded or failed; the state resets by itself when the source changes. */
  private readonly loadedSrc = signal<string | null>(null);
  private readonly failedSrc = signal<string | null>(null);

  protected readonly src = computed(() => this.contact()?.avatar?.src ?? null);

  protected readonly visible = computed(() => {
    const current = this.contact();
    return !!(current?.avatar || current?.first_name || current?.last_name);
  });

  protected readonly showImage = computed(() => {
    const source = this.src();
    return !!source && this.failedSrc() !== source;
  });

  protected readonly imageLoaded = computed(() => {
    const source = this.src();
    return !!source && this.loadedSrc() === source;
  });

  protected readonly initials = computed(() => {
    const current = this.contact();
    const first = current?.first_name?.charAt(0).toUpperCase() ?? '';
    const last = current?.last_name?.charAt(0).toUpperCase() ?? '';
    return first + last;
  });

  protected markLoaded(): void {
    this.loadedSrc.set(this.src());
  }

  protected markFailed(): void {
    this.failedSrc.set(this.src());
  }
}
