import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { ConfigurationService } from './configuration.service';
import { SupabaseService } from './supabase.service';
import { TaskTypesService } from './task-types.service';

/** Lets the route through when a salesperson is signed in, else redirects to /login. */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const taskTypes = inject(TaskTypesService);
  const configuration = inject(ConfigurationService);
  const router = inject(Router);

  if (auth.identity() === null) {
    const identity = await auth.loadIdentity();
    if (identity) {
      await taskTypes.load();
      await configuration.load();
    }
  }
  return auth.identity() !== null ? true : router.parseUrl('/login');
};

/**
 * Child guard of the admin-only routes; authGuard has already loaded the identity.
 * Non-administrators are sent to /.
 */
export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.identity()?.administrator === true ? true : router.parseUrl('/');
};

/** Keeps /login for signed-out visitors; a visitor with a session is sent to /. */
export const loginGuard: CanActivateFn = async () => {
  const supabase = inject(SupabaseService);
  const router = inject(Router);

  const { data } = await supabase.client.auth.getSession();
  return data.session ? router.parseUrl('/') : true;
};
