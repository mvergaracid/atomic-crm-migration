import { Injectable } from '@angular/core';
import { createClient } from '@supabase/supabase-js';
import { APP_CONFIG } from './app-config';

/**
 * The only Supabase client of the app. It always uses the publishable key plus the
 * signed-in user's session, so row level security applies to every query.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly client = createClient(APP_CONFIG.supabaseUrl, APP_CONFIG.supabaseAnonKey);
}
