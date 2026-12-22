import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { MobileCreateMenuComponent } from './mobile-create-menu.component';

@Component({
  selector: 'app-mobile-layout',
  imports: [RouterLink, RouterOutlet, MobileCreateMenuComponent],
  styleUrl: './layout.css',
  template: `
    <main class="mobile-main">
      <router-outlet />
    </main>
    <nav class="mobile-nav" aria-label="CRM navigation">
      <a routerLink="/">Dashboard</a>
      <a routerLink="/contacts">Contacts</a>
      <app-mobile-create-menu />
      <a routerLink="/tasks">Tasks</a>
    </nav>
  `,
})
export class MobileLayout {}
