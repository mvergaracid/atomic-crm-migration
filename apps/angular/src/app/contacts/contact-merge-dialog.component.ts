import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ToastService } from '../core/toast.service';
import {
  AutocompleteComboboxComponent,
  AutocompleteOption,
} from '../shared/autocomplete-combobox.component';
import { ModalComponent } from '../shared/modal.component';
import { ContactSummary } from './contact.model';
import { ContactsApiService } from './contacts-api.service';

interface MergeCounts {
  notes: number;
  tasks: number;
  deals: number;
}

/** Name line and position line of a contact option, as ContactOption.tsx shows them. */
function optionName(contact: ContactSummary): string {
  return [contact.first_name, contact.last_name].filter(Boolean).join(' ');
}

function optionDetail(contact: ContactSummary): string {
  if (contact.title && contact.company_name) return `${contact.title} at ${contact.company_name}`;
  return contact.title || contact.company_name || '';
}

function optionLabel(contact: ContactSummary): string {
  const detail = optionDetail(contact);
  return detail ? `${optionName(contact)} (${detail})` : optionName(contact);
}

/** "1 note will be reassigned" style line; the count comes from the database. */
function countLine(count: number, singular: string, plural: string, verb: string): string {
  return `• ${count} ${count !== 1 ? plural : singular} ${verb}`;
}

/**
 * Button "Merge with another contact" and its dialog, shown on the desktop edit page. The current
 * contact is deleted by the merge and the target is kept. The merge runs only in the merge_contacts
 * Edge Function. Port of src/components/atomic-crm/contacts/ContactMergeButton.tsx.
 */
@Component({
  selector: 'app-contact-merge-dialog',
  imports: [AutocompleteComboboxComponent, ModalComponent],
  template: `
    <button type="button" class="merge-button" (click)="openDialog()">
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
        <path d="M2 4h10M9 1.5L12 4 9 6.5M12 10H2M5 7.5L2 10l3 2.5" fill="none" stroke="currentColor" />
      </svg>
      Merge with another contact
    </button>

    @if (open()) {
      <app-modal labelledBy="contact-merge-title" (closed)="close()">
        <h2 id="contact-merge-title">Merge Contact</h2>
        <p>Merge this contact with another one.</p>

        <div class="merge-body">
          <div class="merge-current">
            <p class="merge-label">Current Contact (will be deleted)</p>
            <div class="merge-option">{{ currentName() }}</div>
            <div class="merge-option-detail">{{ currentDetail() }}</div>

            <p class="merge-label">Target Contact (will be kept)</p>
            <app-autocomplete-combobox
              ariaLabel="Target contact"
              [options]="candidateOptions()"
              [value]="winner()?.id ?? null"
              [selectedLabel]="winnerLabel()"
              (search)="searchCandidates($event)"
              (valueChange)="pickTarget($event)"
            />
          </div>

          @if (winner()) {
            <div class="merge-summary">
              <p class="merge-label">What will be merged:</p>
              @if (counts(); as c) {
                <ul>
                  @if (c.notes > 0) {
                    <li>{{ countNotes(c.notes) }}</li>
                  }
                  @if (c.tasks > 0) {
                    <li>{{ countTasks(c.tasks) }}</li>
                  }
                  @if (c.deals > 0) {
                    <li>{{ countDeals(c.deals) }}</li>
                  }
                  @if (emailCount() > 0) {
                    <li>{{ countEmails(emailCount()) }}</li>
                  }
                  @if (phoneCount() > 0) {
                    <li>{{ countPhones(phoneCount()) }}</li>
                  }
                  @if (isNothingToMerge(c)) {
                    <li>No additional data to merge</li>
                  }
                </ul>
              }
            </div>

            <div class="merge-alert" role="alert">
              <strong>Warning: Destructive Operation</strong>
              <p>All data will be transferred to the second contact. This action cannot be undone.</p>
            </div>
          }
        </div>

        <div class="merge-footer">
          <button type="button" (click)="close()" [disabled]="merging()">Cancel</button>
          <button type="button" (click)="confirm()" [disabled]="!winner() || merging()">
            {{ merging() ? 'Merging...' : 'Merge Contacts' }}
          </button>
        </div>
      </app-modal>
    }
  `,
  styles: `
    .merge-button {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.25rem 0.5rem;
      border: 1px solid #d4d4d8;
      border-radius: 0.375rem;
      background: #ffffff;
      cursor: pointer;
    }

    .merge-body {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      margin-top: 1rem;
    }

    .merge-current {
      padding: 1rem;
      border: 1px solid #d4d4d8;
      border-radius: 0.5rem;
    }

    .merge-label {
      margin: 0.5rem 0;
      font-weight: 600;
      font-size: 0.875rem;
    }

    .merge-option-detail {
      color: #6b7280;
      font-size: 0.75rem;
    }

    .merge-summary ul {
      margin: 0;
      padding-left: 1rem;
      color: #4b5563;
      font-size: 0.875rem;
    }

    .merge-alert {
      padding: 0.75rem;
      border: 1px solid #fca5a5;
      border-radius: 0.5rem;
      color: #b91c1c;
      font-size: 0.875rem;
    }

    .merge-alert p {
      margin: 0.25rem 0 0;
    }

    .merge-footer {
      display: flex;
      justify-content: flex-end;
      gap: 0.5rem;
      margin-top: 1rem;
    }
  `,
})
export class ContactMergeDialogComponent {
  /** The current contact: the one the merge deletes. */
  readonly contact = input.required<ContactSummary>();

  private readonly api = inject(ContactsApiService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly open = signal(false);
  protected readonly winner = signal<ContactSummary | null>(null);
  protected readonly candidates = signal<ContactSummary[]>([]);
  protected readonly counts = signal<MergeCounts | null>(null);
  protected readonly merging = signal(false);
  private searchCounter = 0;
  private countsCounter = 0;

  protected readonly currentName = computed(() => optionName(this.contact()));
  protected readonly currentDetail = computed(() => optionDetail(this.contact()));
  protected readonly winnerLabel = computed(() => {
    const winner = this.winner();
    return winner ? optionLabel(winner) : null;
  });
  protected readonly candidateOptions = computed<AutocompleteOption[]>(() =>
    this.candidates().map((candidate) => ({ value: candidate.id, label: optionLabel(candidate) })),
  );
  protected readonly emailCount = computed(() => this.contact().email_jsonb?.length ?? 0);
  protected readonly phoneCount = computed(() => this.contact().phone_jsonb?.length ?? 0);

  /** Opens the dialog and preselects the first contact with the same first and last name. */
  protected async openDialog(): Promise<void> {
    this.winner.set(null);
    this.counts.set(null);
    this.candidates.set([]);
    this.open.set(true);
    try {
      const [match] = await this.api.sameNameContacts(this.contact());
      if (this.open() && match) this.chooseWinner(match);
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  protected close(): void {
    if (this.merging()) return;
    this.open.set(false);
  }

  protected async searchCandidates(query: string): Promise<void> {
    const request = ++this.searchCounter;
    try {
      const rows = await this.api.mergeCandidates(this.contact().id, query);
      if (request === this.searchCounter) this.candidates.set(rows);
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  protected pickTarget(id: number | null): void {
    if (id === null) {
      this.winner.set(null);
      this.counts.set(null);
      return;
    }
    const picked = this.candidates().find((candidate) => candidate.id === id);
    if (picked) this.chooseWinner(picked);
  }

  /** Confirms the merge through the Edge Function, then opens the winner's page (R-57). */
  protected async confirm(): Promise<void> {
    const winner = this.winner();
    if (!winner || this.merging()) return;
    this.merging.set(true);
    try {
      await this.api.merge(this.contact().id, winner.id);
      this.toast.show('Contacts merged successfully');
      this.open.set(false);
      await this.router.navigate(['/contacts', winner.id, 'show']);
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Failed to merge contacts');
    } finally {
      this.merging.set(false);
    }
  }

  protected countNotes(count: number): string {
    return countLine(count, 'note', 'notes', 'will be reassigned');
  }

  protected countTasks(count: number): string {
    return countLine(count, 'task', 'tasks', 'will be reassigned');
  }

  protected countDeals(count: number): string {
    return countLine(count, 'deal', 'deals', 'will be updated');
  }

  protected countEmails(count: number): string {
    return `• ${count} email ${count !== 1 ? 'addresses' : 'address'} will be added`;
  }

  protected countPhones(count: number): string {
    return countLine(count, 'phone number', 'phone numbers', 'will be added');
  }

  protected isNothingToMerge(counts: MergeCounts): boolean {
    return (
      counts.notes === 0 &&
      counts.tasks === 0 &&
      counts.deals === 0 &&
      this.emailCount() === 0 &&
      this.phoneCount() === 0
    );
  }

  private chooseWinner(contact: ContactSummary): void {
    this.winner.set(contact);
    void this.loadCounts();
  }

  /** Counts of what the merge moves from the current contact (read in parallel, as React). */
  private async loadCounts(): Promise<void> {
    const request = ++this.countsCounter;
    const id = this.contact().id;
    try {
      const [notes, tasks, deals] = await Promise.all([
        this.api.countNotes(id),
        this.api.countTasks(id),
        this.api.countDeals(id),
      ]);
      if (request === this.countsCounter) this.counts.set({ notes, tasks, deals });
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
