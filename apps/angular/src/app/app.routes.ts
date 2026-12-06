import { Routes } from '@angular/router';
import { authGuard, loginGuard } from './core/auth.guard';
import { AppShell } from './layout/app-shell.component';
import { LoginPage } from './login/login-page.component';
import { DashboardPage } from './dashboard/dashboard-page.component';
import { TasksPage } from './tasks/tasks-page.component';
import { ContactShowPage } from './contacts/contact-show-page.component';

export const routes: Routes = [
  { path: 'login', component: LoginPage, canActivate: [loginGuard] },
  {
    path: '',
    component: AppShell,
    canActivate: [authGuard],
    children: [
      { path: '', component: DashboardPage },
      { path: 'tasks', component: TasksPage },
      { path: 'contacts/:id/show', component: ContactShowPage },
    ],
  },
  { path: '**', redirectTo: '' },
];
