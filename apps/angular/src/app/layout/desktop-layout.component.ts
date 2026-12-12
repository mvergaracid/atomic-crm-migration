import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-desktop-layout',
  imports: [RouterLink, RouterOutlet],
  styleUrl: './layout.css',
  template: `
    <header class="desktop-header">
      <a class="brand" routerLink="/">Atomic CRM</a>
      <nav aria-label="CRM navigation">
        <a routerLink="/">Dashboard</a>
        <a routerLink="/deals">Deals</a>
        @if (auth.identity()?.administrator) {
          <a routerLink="/settings">Settings</a>
        }
        <button type="button" (click)="logout()">Logout</button>
      </nav>
    </header>
    <main class="desktop-main">
      <router-outlet />
    </main>
  `,
})
export class DesktopLayout {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/login');
  }
}
