import { createClient } from '@supabase/supabase-js';

// Public client configuration supplied for the Bookings Supabase project.
// Values can be overridden via VITE_BOOKINGS_SUPABASE_* or VITE_SUPABASE_* env vars.
const DEFAULT_BOOKINGS_URL = 'https://jtgeobrrytleytjcaoqv.supabase.co';
const DEFAULT_BOOKINGS_ANON_KEY = 'sb_publishable_Mlpj9tSyyNB6KooLW1VI8w_hWwUYZEi';

function cleanValue(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/^["']+|["']+$/g, '').trim();
}

function resolveValidSupabaseUrl(candidates: unknown[], fallback: string): string {
  for (const raw of candidates) {
    const cleaned = cleanValue(raw);
    if (!cleaned) continue;
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      // Ignore malformed env values and try the next candidate.
    }
  }
  return fallback;
}

function resolveValidAnonKey(candidates: unknown[], fallback: string): string {
  for (const raw of candidates) {
    const cleaned = cleanValue(raw);
    if (cleaned && !/^https?:\/\//i.test(cleaned)) {
      return cleaned;
    }
  }
  return fallback;
}

const bookingsUrl = resolveValidSupabaseUrl(
  [import.meta.env.VITE_BOOKINGS_SUPABASE_URL, import.meta.env.VITE_SUPABASE_URL],
  DEFAULT_BOOKINGS_URL,
);

const bookingsAnonKey = resolveValidAnonKey(
  [import.meta.env.VITE_BOOKINGS_SUPABASE_ANON_KEY, import.meta.env.VITE_SUPABASE_ANON_KEY],
  DEFAULT_BOOKINGS_ANON_KEY,
);

export const bookingsSupabase = createClient(bookingsUrl, bookingsAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: 'sakura-bookings-auth',
  },
});
