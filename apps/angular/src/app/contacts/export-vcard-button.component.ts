import { Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { exportToVCard, vcardFileName } from './vcard';
import { ContactSummary } from './contact.model';
import { ContactsApiService } from './contacts-api.service';

interface VCardPhoto {
  base64: string;
  mimeType: string;
}

/** Base64 payload of a blob (the part after the comma of its data URL). */
function readBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Saves the text as a file through a temporary link, as the React export does. */
function downloadVCard(content: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/vcard;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * "Export to vCard" button of the edit page. The avatar is downloaded and embedded as a PHOTO when
 * it can be fetched; a failed download only drops the photo. A contact whose email or phone has no
 * type makes the export throw, with no file and no message, as in React (R-CONTACTS-49, kept on
 * purpose). Port of src/components/atomic-crm/contacts/ExportVCardButton.tsx.
 *
 * Parity note (R-CONTACTS-49): the rejection must reach the browser as an uncaught error, as in
 * React. provideBrowserGlobalErrorListeners() (app.config.ts) registers a bubble-phase
 * 'unhandledrejection' listener on window that calls preventDefault(), which would mark it handled.
 * The capture-phase listener below runs first for this button's own export promise only, and stops
 * propagation so Angular's listener does not run. Other rejections still reach Angular's ErrorHandler.
 */
@Component({
  selector: 'app-export-vcard-button',
  template: `
    <button type="button" class="vcard-button" (click)="onExportClick()">
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
        <path d="M3 1.5h5l3 3v8H3z M8 1.5v3h3" fill="none" stroke="currentColor" />
      </svg>
      Export to vCard
    </button>
  `,
  styles: `
    .vcard-button {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.25rem 0.5rem;
      border: 1px solid #d4d4d8;
      border-radius: 0.375rem;
      background: #ffffff;
      cursor: pointer;
    }
  `,
})
export class ExportVCardButtonComponent {
  readonly contact = input.required<ContactSummary>();

  private readonly api = inject(ContactsApiService);
  /** Export promises started by this button's clicks, so only their rejections are let through. */
  private readonly pendingExports = new WeakSet<Promise<void>>();
  /** Company name for the ORG line; undefined while loading or when the contact has no company. */
  protected readonly companyName = signal<string | undefined>(undefined);

  constructor() {
    effect(() => {
      const companyId = this.contact().company_id;
      void this.loadCompanyName(companyId);
    });

    const onUnhandledRejection = (event: PromiseRejectionEvent): void => {
      if (!this.pendingExports.has(event.promise)) {
        return;
      }
      this.pendingExports.delete(event.promise);
      event.stopImmediatePropagation();
    };
    window.addEventListener('unhandledrejection', onUnhandledRejection, { capture: true });
    inject(DestroyRef).onDestroy(() =>
      window.removeEventListener('unhandledrejection', onUnhandledRejection, { capture: true }),
    );
  }

  /**
   * Click handler. The export promise is registered so that its rejection (R-49) is not cancelled by
   * Angular's global listener. It is not chained, so the rejection stays unhandled, as in React.
   */
  protected onExportClick(): void {
    const pending = this.handleExport();
    this.pendingExports.add(pending);
  }

  /**
   * Click handler, not awaited by the template and without a catch: a rejection from
   * exportToVCard (R-49) stays unhandled, so no file is produced, as in React.
   */
  protected async handleExport(): Promise<void> {
    const contact = this.contact();
    let photo: VCardPhoto | undefined;
    if (contact.avatar?.src) {
      try {
        const response = await fetch(contact.avatar.src);
        const blob = await response.blob();
        photo = { base64: await readBase64(blob), mimeType: blob.type || 'image/png' };
      } catch (error: unknown) {
        console.error('Loading the avatar for the vCard failed', error);
      }
    }
    const content = exportToVCard(contact, this.companyName(), photo);
    downloadVCard(content, vcardFileName(contact));
  }

  private async loadCompanyName(companyId: number | null): Promise<void> {
    if (companyId === null) {
      this.companyName.set(undefined);
      return;
    }
    try {
      const [company] = await this.api.companiesByIds([companyId]);
      this.companyName.set(company?.name);
    } catch (error: unknown) {
      console.error('Loading the company for the vCard failed', error);
    }
  }
}
