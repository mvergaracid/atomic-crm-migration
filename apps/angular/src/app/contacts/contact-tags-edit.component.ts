import { Component, effect, inject, input, output, signal } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { ToastService } from '../core/toast.service';
import { ModalComponent } from '../shared/modal.component';
import { ContactSummary, Tag } from './contact.model';
import { ContactsApiService } from './contacts-api.service';
import { TagFormComponent } from './tag-form.component';
import { TagsApiService } from './tags-api.service';

/** How many tags the "Add tag" menu offers (the first ones by name, as the React menu). */
const OFFERED_TAGS = 10;

/**
 * Tags of the contact as chips, with a button to unlink each one (the tag itself stays), an "Add
 * tag" menu of the first tags it lacks, and a dialog to create a tag and assign it at once.
 * Port of TagsListEdit.tsx and TagCreateModal.
 */
@Component({
  selector: 'app-contact-tags-edit',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, ModalComponent, TagFormComponent],
  template: `
    <div class="tag-chips">
      @for (tag of chips(); track tag.id) {
        <div class="tag-chip" [style.background-color]="tag.color">
          {{ tag.name }}
          <button type="button" class="tag-chip-remove" (click)="unlink(tag)">
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
              <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.5" />
            </svg>
          </button>
        </div>
      }
    </div>

    <button type="button" [cdkMenuTriggerFor]="addMenu">Add tag</button>
    <ng-template #addMenu>
      <div cdkMenu class="tag-menu">
        @for (tag of offered(); track tag.id) {
          <button type="button" cdkMenuItem (cdkMenuItemTriggered)="link(tag)">{{ tag.name }}</button>
        }
        <button type="button" cdkMenuItem (cdkMenuItemTriggered)="openCreate()">
          Create new tag
        </button>
      </div>
    </ng-template>

    @if (creating()) {
      <app-modal labelledBy="tag-create-title" (closed)="creating.set(false)">
        <h2 id="tag-create-title">Create a new tag</h2>
        <app-tag-form
          cancelLabel="Cancel"
          (saved)="createAndLink($event)"
          (cancelled)="creating.set(false)"
        />
      </app-modal>
    }
  `,
  styles: `
    .tag-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem;
      margin-bottom: 0.5rem;
    }

    .tag-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.125rem 0.5rem;
      border-radius: 9999px;
      font-size: 0.875rem;
    }

    .tag-chip-remove {
      border: none;
      background: none;
      cursor: pointer;
      padding: 0;
      color: inherit;
    }

    .tag-menu {
      display: flex;
      flex-direction: column;
      background: #ffffff;
      border: 1px solid #d4d4d8;
      border-radius: 0.375rem;
      padding: 0.25rem;
    }

    .tag-menu [cdkMenuItem] {
      padding: 0.375rem 0.5rem;
      border: none;
      background: none;
      text-align: left;
      cursor: pointer;
    }
  `,
})
export class ContactTagsEditComponent {
  readonly contact = input.required<ContactSummary>();
  /** Emitted after a change to the contact's tags was saved, so the page reloads. */
  readonly changed = output<void>();

  private readonly api = inject(ContactsApiService);
  private readonly tagsApi = inject(TagsApiService);
  private readonly toast = inject(ToastService);

  protected readonly chips = signal<Tag[]>([]);
  protected readonly offered = signal<Tag[]>([]);
  protected readonly creating = signal(false);

  constructor() {
    effect(() => {
      const current = this.contact();
      void this.loadTags(current.tags, current.id);
    });
  }

  protected openCreate(): void {
    this.creating.set(true);
  }

  protected async link(tag: Tag): Promise<void> {
    await this.setTags([...this.contact().tags, tag.id]);
  }

  protected async unlink(tag: Tag): Promise<void> {
    await this.setTags(this.contact().tags.filter((id) => id !== tag.id));
  }

  protected async createAndLink(created: { name: string; color: string }): Promise<void> {
    try {
      const tag = await this.tagsApi.create(created);
      this.creating.set(false);
      await this.setTags([...this.contact().tags, tag.id]);
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  private async setTags(tags: number[]): Promise<void> {
    try {
      await this.api.update(this.contact().id, { tags });
      this.changed.emit();
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  private async loadTags(linkedIds: number[], contactId: number): Promise<void> {
    try {
      const [linked, first] = await Promise.all([
        this.tagsApi.byIds(linkedIds),
        this.tagsApi.firstTags(OFFERED_TAGS),
      ]);
      if (contactId !== this.contact().id) return;
      this.chips.set(linked);
      this.offered.set(first.filter((tag) => !linkedIds.includes(tag.id)));
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
