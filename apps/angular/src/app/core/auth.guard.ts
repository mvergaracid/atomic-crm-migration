import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';
import { TaskTypesService } from './task-types.service';

/** Lets the route through when a salesperson is signed in, else redirects to /login. */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const taskTypes = inject(TaskTypesService);
  const router = inject(Router);

  if (auth.identity() === null) {
    const identity = await auth.loadIdentity();
    if (identity) {
      await taskTypes.load();
    }
  }
  return auth.identity() !== null ? true : router.parseUrl('/login');
};

/** Keeps /login for signed-out visitors; a visitor with a session is sent to /. */
export const loginGuard: CanActivateFn = async () => {
  const supabase = inject(SupabaseService);
  const router = inject(Router);

  const { data } = await supabase.client.auth.getSession();
  return data.session ? router.parseUrl('/') : true;
};
