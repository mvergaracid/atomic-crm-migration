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
 */
export const angularAdapter: Adapter = { ...reactAdapter, name: "angular" };
