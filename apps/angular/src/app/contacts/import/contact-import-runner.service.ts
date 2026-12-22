import { Injectable, inject, signal } from '@angular/core';
import * as Papa from 'papaparse';
import { ToastService } from '../../core/toast.service';
import { ContactListStore } from '../contact-list.store';
import { ContactImportService, ImportRow } from './contact-import.service';

const BATCH_SIZE = 10;
const COMPLETE_MESSAGE_MS = 10000;
const PARSE_FAILED_MESSAGE =
  'Failed to import this file, please make sure you provided a valid CSV file.';
/** Phone numbers keep their text (leading zeros); the other cells are typed by the parser. */
const TEXT_ONLY_COLUMNS: readonly string[] = ['phone_work', 'phone_home', 'phone_other'];

/** Blocks closing the tab while an import runs, as the React importer does. */
function warnBeforeUnload(event: BeforeUnloadEvent): void {
  event.preventDefault();
}

/**
 * Parses a contacts CSV and imports the rows in sequential batches of 10. The date of the import is
 * read once, so every row and batch shares it. Rows the database refuses are counted as errors, and
 * the final toast reports the totals.
 */
@Injectable({ providedIn: 'root' })
export class ContactImportRunnerService {
  private readonly contactImport = inject(ContactImportService);
  private readonly store = inject(ContactListStore);
  private readonly toast = inject(ToastService);

  readonly isImporting = signal(false);

  run(file: File): void {
    this.isImporting.set(true);
    window.addEventListener('beforeunload', warnBeforeUnload);
    const today = new Date().toISOString();
    Papa.parse<ImportRow>(file, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: (field) => !TEXT_ONLY_COLUMNS.includes(String(field)),
      complete: (results) => {
        void this.importRows(results.data, results.errors.length, today);
      },
      error: () => {
        this.finish();
        this.toast.show(PARSE_FAILED_MESSAGE);
      },
    });
  }

  private async importRows(rows: ImportRow[], parseErrorCount: number, today: string): Promise<void> {
    let importCount = 0;
    let errorCount = parseErrorCount;
    try {
      for (let start = 0; start < rows.length; start += BATCH_SIZE) {
        const batch = rows.slice(start, start + BATCH_SIZE);
        try {
          const created = await this.contactImport.importBatch(batch, today);
          importCount += created;
          errorCount += batch.length - created;
        } catch (error: unknown) {
          // A batch that cannot be built counts entirely as errors.
          console.error('Failed to import a batch', error);
          errorCount += batch.length;
        }
      }
      this.toast.show(
        `Import complete. Imported ${importCount} records, with ${errorCount} errors`,
        { durationMs: COMPLETE_MESSAGE_MS },
      );
      await this.reloadList();
    } finally {
      this.finish();
    }
  }

  private async reloadList(): Promise<void> {
    try {
      await this.store.reload();
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  private finish(): void {
    this.isImporting.set(false);
    window.removeEventListener('beforeunload', warnBeforeUnload);
  }
}
