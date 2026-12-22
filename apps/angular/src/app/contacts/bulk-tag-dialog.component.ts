import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { ToastService } from '../core/toast.service';
import { ModalComponent } from '../shared/modal.component';
import { ContactsApiService } from './contacts-api.service';
import { ContactListStore } from './contact-list.store';
import { Contact, Tag } from './contact.model';
import { TagFormComponent } from './tag-form.component';
import { TagsApiService } from './tags-api.service';

const ALL_TAGS_LIMIT = 1000;
const ADD_FAILED_MESSAGE = 'Failed to add tag to contacts';

/**
 * Bulk tagging of the selected contacts. Choosing a tag adds it to the contacts that lack it, or
 * removes it from all of them when all have it. Updates run in parallel and send only the tags field.
 * A failure keeps the dialog and the selection, and the updates that succeeded are not reverted.
 */
@Component({
  selector: 'app-bulk-tag-dialog',
  imports: [ModalComponent, TagFormComponent],
  template: `
    <app-modal labelledBy="bulk-tag-title" (closed)="closed.emit()">
      @if (mode() === 'select') {
        <h2 id="bulk-tag-title">Add tag to contacts</h2>
        <p>Choose an existing tag or create a new one for the selected contacts.</p>
        <div class="bulk-tag-list">
          @for (tag of tags(); track tag.id) {
            <button
              type="button"
              class="tag-badge"
              [style.background-color]="tag.color"
              [disabled]="applying()"
              (click)="applyTag(tag)"
            >{{ tag.name }}</button>
          } @empty {
            <p>No tags yet. Create one to tag the selected contacts.</p>
          }
        </div>
        <button type="button" [disabled]="applying()" (click)="mode.set('create')">Create new tag</button>
      } @else {
        <h2 id="bulk-tag-title">Create a new tag</h2>
        <p>Create a new tag and apply it to the selected contacts.</p>
        <app-tag-form cancelLabel="Back to tags" (saved)="createTag($event)" (cancelled)="mode.set('select')" />
      }
    </app-modal>
  `,
})
export class BulkTagDialogComponent implements OnInit {
  /** Ids of the selected contacts, read once when the dialog opens. */
  readonly contactIds = input.required<number[]>();
  readonly closed = output<void>();

  private readonly api = inject(ContactsApiService);
  private readonly tagsApi = inject(TagsApiService);
  private readonly store = inject(ContactListStore);
  private readonly toast = inject(ToastService);

  protected readonly mode = signal<'select' | 'create'>('select');
  protected readonly tags = signal<Tag[]>([]);
  protected readonly applying = signal(false);
  private contacts: Contact[] = [];

  ngOnInit(): void {
    void this.load();
  }

  protected async applyTag(tag: Tag): Promise<void> {
    if (this.applying() || this.contacts.length === 0) return;
    const withoutTag = this.contacts.filter((contact) => !contact.tags.includes(tag.id));
    const isRemoving = withoutTag.length === 0;
    const toUpdate = isRemoving ? this.contacts : withoutTag;

    this.applying.set(true);
    try {
      await Promise.all(
        toUpdate.map((contact) =>
          this.api.update(contact.id, {
            tags: isRemoving
              ? contact.tags.filter((id) => id !== tag.id)
              : [...contact.tags, tag.id],
          }),
        ),
      );
      this.toast.show(resultMessage(isRemoving, toUpdate.length));
      this.closed.emit();
      this.store.clearSelection();
      await this.store.reload();
    } catch {
      this.toast.show(ADD_FAILED_MESSAGE);
    } finally {
      this.applying.set(false);
    }
  }

  protected async createTag(payload: { name: string; color: string }): Promise<void> {
    try {
      const tag = await this.tagsApi.create(payload);
      await this.applyTag(tag);
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  private async load(): Promise<void> {
    try {
      const [contacts, tags] = await Promise.all([
        this.api.getManyFromTable(this.contactIds()),
        this.tagsApi.firstTags(ALL_TAGS_LIMIT),
      ]);
      this.contacts = contacts;
      this.tags.set(tags);
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}

function resultMessage(isRemoving: boolean, count: number): string {
  const verb = isRemoving ? 'removed from' : 'added to';
  const noun = count === 1 ? 'contact' : 'contacts';
  return `Tag ${verb} ${count} ${noun}`;
}
