import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ToastService } from '../core/toast.service';
import { DealArchivedListComponent } from './deal-archived-list.component';
import { DealsApiService } from './deals-api.service';
import { CsvImportRunnerService } from './import/csv-import-runner.service';

/**
 * Empty state shown instead of the board when there are no open deals and no filters. It only
 * invites creating a deal when at least one contact exists; otherwise it asks for a contact.
 * Nothing is shown while the contact check is pending.
 */
@Component({
  selector: 'app-deal-empty',
  imports: [RouterLink, DealArchivedListComponent],
  template: `
    @if (hasContacts() === true) {
      <div class="deal-empty">
        <h3>No deals found</h3>
        <p>It seems your deal list is empty.</p>
        <a routerLink="/deals/create">Create deal</a>
        <button
          type="button"
          [disabled]="runner.isImporting()"
          [title]="runner.isImporting() ? 'Import in progress…' : null"
          (click)="openImport()"
        >Import CSV</button>
        <app-deal-archived-list />
      </div>
    }
    @if (hasContacts() === false) {
      <div class="deal-empty">
        <h3>No deals found</h3>
        <p>
          It seems your contact list is empty.<br />
          <a href="#/contacts/create">Add your first contact</a> before creating a deal.
        </p>
      </div>
    }
  `,
})
export class DealEmptyComponent implements OnInit {
  private readonly api = inject(DealsApiService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly runner = inject(CsvImportRunnerService);

  /** null while the contact check is pending. */
  protected readonly hasContacts = signal<boolean | null>(null);

  protected openImport(): void {
    void this.router.navigate(['/deals', 'import']);
  }

  async ngOnInit(): Promise<void> {
    try {
      this.hasContacts.set(await this.api.hasAnyContact());
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
