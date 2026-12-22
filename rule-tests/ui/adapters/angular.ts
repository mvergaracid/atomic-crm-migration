import { reactAdapter, type Adapter } from "./react";

/**
 * Adapter for the Angular migration. It starts as the React adapter because the
 * migration must keep the same routes, roles and accessible names; override a
 * function here only when the Angular app genuinely differs (and say why).
 *
 * Deals functions inherited from the React adapter, and the Angular DOM contract each
 * one depends on (the plan step that builds it, archaeology/migration/deals/plan.json):
 *
 * Board and list (steps 6-8)
 * - openBoard: /#/deals with the "Add filter" menu button and the board columns.
 * - boardColumn: an <h3> stage label whose parent parent is the column; the column
 *   counts its role=button cards only.
 * - dealCard: role=button card whose first text line is the deal name (with "Company - ").
 *
 * Toolbar and forms (steps 7, 10, 11)
 * - openNewDealForm: the "New Deal" link (/#/deals/create) and the create dialog.
 * - fillDealForm / saveDealForm: the deal form controls (step 10) and the Save button.
 * - openEditDeal: the edit dialog reached from the card (/#/deals/:id, step 11).
 *
 * Deal page (step 12)
 * - openDeal: the deal show dialog (/#/deals/:id/show).
 *
 * Drag (step 9)
 * - moveCard, dragAndCancel, dropInPlace: Space to lift, arrows to move, Space to drop,
 *   Escape to cancel; the pointer path uses CDK drag-drop.
 *
 * Settings (step 17)
 * - openSettings: /#/settings with the "Stages" heading.
 * - removeSettingsItem / addSettingsItem: classes button-remove-<source>-<n> and
 *   button-add-<source>, input names <source>.<n>.label.
 * - togglePipelineStatus: a button named by the stage label (aria-pressed).
 * - saveSettings: the "Save" button.
 *
 * Dashboard (step 18)
 * - openDashboard: "Upcoming tasks" heading and the revenue chart (last <svg> containing <rect>).
 * - dashboardText: visible text of the page, used to check "Latest Activity" and the absence
 *   of the pipeline widget.
 * - chartTooltips: <strong> inside the hover tooltip div, read through its parent element.
 *
 * CSV import (steps 15-16)
 * - importDealsCsv: the "Import CSV" dialog with an input[type=file] and the completion message.
 *
 * Contacts functions inherited from the React adapter, and the Angular DOM contract each one
 * depends on (the plan step that builds it, archaeology/migration/contacts/plan.json):
 *
 * List (steps 6-8)
 * - openContactList: /#/contacts with the "Search name, company..." textbox (step 7).
 * - importContactsCsv: the first "Import CSV" button (toolbar or empty state), an
 *   input[type=file] inside role=dialog, "Start import" and the "Import complete. Imported N
 *   records" message (step 10).
 *
 * Form, create and edit (steps 11-13)
 * - openNewContactForm: /#/contacts/create with a "First name" label (step 12).
 * - openEditContact: /#/contacts/:id with a "First name" label (step 13).
 *
 * Contact page (steps 14-16)
 * - openContact: /#/contacts/:id/show with the "Personal info" heading (step 14).
 *
 * Implicit contracts the contact specs rely on (not called by a function above):
 * - role=group "Email addresses" and "Phone numbers" (fieldset + legend), with one textbox per row
 *   as the only textbox of the group (step 11).
 * - role=checkbox row selector placed before the row link, as the first checkbox preceding it
 *   (step 8).
 * - tag chip: the tag name as a direct text node with its remove button inside (step 14).
 * - localStorage key ending in "contacts.recentlyViewed", holding JSON [{ id, viewedAt }] (step 5).
 * - "Merge Contact" dialog with a combobox for the target contact (step 17).
 * - header "Search" button that opens the search dialog, with its "Recently viewed" group (step 19).
 * - vCard export button "Export to vCard" on the edit page (step 18). Its failure must reach
 *   Playwright as a page error (R-CONTACTS-49), which the component guarantees.
 */
export const angularAdapter: Adapter = { ...reactAdapter, name: "angular" };
