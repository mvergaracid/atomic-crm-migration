import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-login-page',
  templateUrl: './login-page.component.html',
  styleUrl: './login-page.component.css',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly signingIn = signal(false);
  protected readonly failed = signal(false);

  protected async onSubmit(event: Event, email: string, password: string): Promise<void> {
    event.preventDefault();
    this.signingIn.set(true);
    this.failed.set(false);
    try {
      await this.auth.signIn(email, password);
      await this.router.navigateByUrl('/');
    } catch {
      this.failed.set(true);
    } finally {
      this.signingIn.set(false);
    }
  }
}
