import { Component, inject, signal } from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { ModalComponent } from '../../shared/modal.component';
import { ContactListStore } from '../contact-list.store';
import { ContactImportRunnerService } from './contact-import-runner.service';
import { CONTACTS_SAMPLE_CSV } from './contacts-sample';

/**
 * Import dialog of the contact list, opened by the "Import CSV" buttons (not a route). Starting the
 * import closes the dialog and runs the import in the background; the result is reported by a toast.
 */
@Component({
  selector: 'app-contact-import-dialog',
  imports: [ModalComponent],
  template: `
    <app-modal labelledBy="contact-import-title" (closed)="close()">
      <h2 id="contact-import-title">Import contacts</h2>
      <p>Here is a sample CSV file you can use as a template</p>
      <p>
        <a [href]="sampleUrl" download="crm_contacts_sample.csv">Download CSV sample</a>
      </p>
      <label for="contact-import-file">CSV File</label>
      <input
        id="contact-import-file"
        type="file"
        accept=".csv,text/csv"
        (change)="selectFile($event)"
      />
      <div>
        <button type="button" [disabled]="!file()" (click)="start()">Start import</button>
      </div>
    </app-modal>
  `,
})
export class ContactImportDialogComponent {
  private readonly runner = inject(ContactImportRunnerService);
  private readonly store = inject(ContactListStore);

  /** Constant data URL of the sample CSV; built here, never from user input. */
  protected readonly sampleUrl: SafeUrl = inject(DomSanitizer).bypassSecurityTrustUrl(
    `data:text/csv;name=crm_contacts_sample.csv;charset=utf-8,${encodeURIComponent(CONTACTS_SAMPLE_CSV)}`,
  );
  protected readonly file = signal<File | null>(null);

  protected selectFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.file.set(input.files?.[0] ?? null);
  }

  protected start(): void {
    const file = this.file();
    if (!file) return;
    this.close();
    this.runner.run(file);
  }

  protected close(): void {
    this.store.importDialogOpen.set(false);
  }
}
