import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { GlobalSearchDialogComponent } from './global-search-dialog.component';

@Component({
  selector: 'app-desktop-layout',
  imports: [GlobalSearchDialogComponent, RouterLink, RouterOutlet],
  styleUrl: './layout.css',
  template: `
    <header class="desktop-header">
      <a class="brand" routerLink="/">Atomic CRM</a>
      <nav aria-label="CRM navigation">
        <a routerLink="/">Dashboard</a>
        <a routerLink="/contacts">Contacts</a>
        <a routerLink="/deals">Deals</a>
        @if (auth.identity()?.administrator) {
          <a routerLink="/settings">Settings</a>
        }
        <button type="button" (click)="logout()">Logout</button>
      </nav>
      <button type="button" class="header-search" aria-label="Search" (click)="searchOpen.set(true)">
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
          <circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" />
          <path d="M9 9l3.5 3.5" stroke="currentColor" />
        </svg>
        Search
      </button>
    </header>
    <main class="desktop-main">
      <router-outlet />
    </main>
    @if (searchOpen()) {
      <app-global-search-dialog (closed)="searchOpen.set(false)" />
    }
  `,
})
export class DesktopLayout {
  protected readonly auth = inject(AuthService);
  protected readonly searchOpen = signal(false);
  private readonly router = inject(Router);

  protected async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/login');
  }
}
