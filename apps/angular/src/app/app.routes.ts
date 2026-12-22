import { Routes } from '@angular/router';
import { authGuard, loginGuard } from './core/auth.guard';
import { AppShell } from './layout/app-shell.component';
import { LoginPage } from './login/login-page.component';
import { DashboardPage } from './dashboard/dashboard-page.component';
import { TasksPage } from './tasks/tasks-page.component';
import { ContactShowPage } from './contacts/contact-show-page.component';
import { ContactListPage } from './contacts/contact-list-page.component';
import { ContactCreatePageComponent } from './contacts/contact-create-page.component';
import { ContactEditPage } from './contacts/contact-edit-page.component';
import { DealsPage } from './deals/deals-page.component';
import { DealCreateDialogComponent } from './deals/deal-create-dialog.component';
import { DealEditDialogComponent } from './deals/deal-edit-dialog.component';
import { DealShowDialogComponent } from './deals/deal-show-dialog.component';
import { DealImportDialogComponent } from './deals/import/deal-import-dialog.component';
import { SettingsPage } from './settings/settings-page.component';
import { CompanyShowPage } from './companies/company-show-page.component';
import { adminGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: 'login', component: LoginPage, canActivate: [loginGuard] },
  {
    path: '',
    component: AppShell,
    canActivate: [authGuard],
    children: [
      { path: '', component: DashboardPage },
      { path: 'tasks', component: TasksPage },
      { path: 'contacts', component: ContactListPage },
      { path: 'contacts/create', component: ContactCreatePageComponent },
      { path: 'contacts/:id/show', component: ContactShowPage },
      { path: 'contacts/:id', component: ContactEditPage },
      { path: 'settings', component: SettingsPage, canActivate: [adminGuard] },
      { path: 'companies/:id/show', component: CompanyShowPage },
      {
        path: 'deals',
        component: DealsPage,
        children: [
          { path: '', children: [] },
          { path: 'create', component: DealCreateDialogComponent },
          { path: 'import', component: DealImportDialogComponent },
          { path: ':id/show', component: DealShowDialogComponent },
          { path: ':id', component: DealEditDialogComponent },
        ],
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
