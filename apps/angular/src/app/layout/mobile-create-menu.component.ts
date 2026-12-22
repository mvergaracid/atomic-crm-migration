import { Component, inject } from '@angular/core';
import { ActivatedRouteSnapshot, Router } from '@angular/router';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import type { ConnectedPosition } from '@angular/cdk/overlay';
import { TaskDialogsService } from '../tasks/task-dialogs.service';
import { ContactCreateSheetComponent } from '../contacts/contact-create-sheet.component';
import { ContactSheetsService } from '../contacts/contact-sheets.service';

const CONTACT_SHOW_PATH = 'contacts/:id/show';

/** Opens above the bottom navigation so the menu stays inside the viewport. */
const MENU_POSITIONS: ConnectedPosition[] = [
  { originX: 'center', originY: 'top', overlayX: 'center', overlayY: 'bottom' },
];

/**
 * Create button in the middle of the mobile bottom navigation. Port of the CreateButton in
 * src/components/atomic-crm/layout/MobileNavigation.tsx. Only the Task entry is ported.
 */
@Component({
  selector: 'app-mobile-create-menu',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, ContactCreateSheetComponent],
  styles: `
    .create-trigger {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 3.5rem;
      height: 3.5rem;
      margin-top: -0.75rem;
      border: none;
      border-radius: 9999px;
      background: #111827;
      color: #ffffff;
      cursor: pointer;
    }

    .create-menu {
      display: flex;
      flex-direction: column;
      min-width: 10rem;
      padding: 0.25rem;
      border-radius: 0.5rem;
      background: #ffffff;
      box-shadow: 0 4px 12px rgb(0 0 0 / 0.15);
    }

    .create-menu [cdkMenuItem] {
      padding: 0.5rem 0.75rem;
      border: none;
      background: none;
      text-align: left;
      cursor: pointer;
    }
  `,
  template: `
    <button
      type="button"
      class="create-trigger"
      aria-label="Create"
      [cdkMenuTriggerFor]="menu"
      [cdkMenuPosition]="menuPositions"
    >
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" />
      </svg>
    </button>

    <ng-template #menu>
      <div cdkMenu class="create-menu">
        <button type="button" cdkMenuItem (cdkMenuItemTriggered)="createContact()">Contact</button>
        <button type="button" cdkMenuItem (cdkMenuItemTriggered)="createTask()">Task</button>
      </div>
    </ng-template>

    <app-contact-create-sheet />
  `,
})
export class MobileCreateMenuComponent {
  protected readonly menuPositions = MENU_POSITIONS;

  private readonly router = inject(Router);
  private readonly taskDialogs = inject(TaskDialogsService);
  private readonly contactSheets = inject(ContactSheetsService);

  /** Opens the create-contact sheet. */
  protected createContact(): void {
    this.contactSheets.openCreate();
  }

  /** Opens the task form, preselecting the contact when the current route is a contact page. */
  protected createTask(): void {
    this.taskDialogs.openCreate({ contactId: this.currentContactId(), contactName: null });
  }

  private currentContactId(): number | null {
    let route: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    while (route) {
      if (route.routeConfig?.path === CONTACT_SHOW_PATH) {
        const contactId = Number(route.params['id']);
        return Number.isInteger(contactId) ? contactId : null;
      }
      route = route.firstChild;
    }
    return null;
  }
}
