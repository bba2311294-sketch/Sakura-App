import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { bookingsSupabase } from '../lib/bookingsSupabase';
import type { BookingRecord } from '../types/domain';
import { APP_TIMEZONE, formatPkr } from '../utils/format';

function formatBookingTimestamp(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: APP_TIMEZONE,
  }).format(parsed);
}

function formatBudget(budget: string | number | null): string {
  if (budget === null || budget === undefined) return 'Not specified';
  if (typeof budget === 'number' && Number.isFinite(budget)) {
    return formatPkr(budget);
  }
  const text = String(budget).trim();
  if (!text) return 'Not specified';
  if (/^\d+(\.\d{1,2})?$/.test(text)) {
    return formatPkr(Number(text));
  }
  return text;
}

function getSafeMailto(email: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  if (/^[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+$/.test(trimmed)) {
    return `mailto:${trimmed}`;
  }
  return null;
}

function getSafeTel(phone: string | null): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^+\d]/g, '');
  if (cleaned.length >= 7) {
    return `tel:${cleaned}`;
  }
  return null;
}

export function BookingsView() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Bookings data state
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('all');

  useEffect(() => {
    let active = true;

    bookingsSupabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session ?? null);
      })
      .catch(() => {
        if (!active) return;
        setSession(null);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    const { data: listener } = bookingsSupabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setBookings([]);
        setFetchError(null);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const fetchBookings = useCallback(async () => {
    setLoadingBookings(true);
    setFetchError(null);
    try {
      const { data, error } = await bookingsSupabase
        .from('bookings')
        .select('id, client_name, email, phone, service, budget, message, created_at')
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error(error.message || 'Unable to load bookings.');
      }

      setBookings((data ?? []) as BookingRecord[]);
    } catch (err) {
      setFetchError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch bookings from Supabase. Please try again.',
      );
    } finally {
      setLoadingBookings(false);
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    fetchBookings();
  }, [session, fetchBookings]);

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setAuthError('Please enter a valid owner email address.');
      return;
    }
    if (!password) {
      setAuthError('Please enter your password.');
      return;
    }

    setSigningIn(true);
    try {
      const { data, error } = await bookingsSupabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error || !data.session) {
        setAuthError(error?.message || 'Invalid email or password.');
        return;
      }

      setPassword('');
      setSession(data.session);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to sign in right now. Please try again.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await bookingsSupabase.auth.signOut();
    setSession(null);
    setBookings([]);
    setSearch('');
    setServiceFilter('all');
    setFetchError(null);
  };

  const serviceOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const item of bookings) {
      const label = item.service?.trim();
      if (label) unique.add(label);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((item) => {
      if (serviceFilter !== 'all' && (item.service?.trim() ?? '') !== serviceFilter) {
        return false;
      }
      if (!q) return true;
      const fields = [item.client_name, item.email, item.service];
      return fields.some((field) => (field ?? '').toLowerCase().includes(q));
    });
  }, [bookings, search, serviceFilter]);

  const hasActiveFilters = search.trim().length > 0 || serviceFilter !== 'all';

  if (checkingSession) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-xs font-medium text-sakura-muted">Sakura Design Agency · Bookings</p>
          <h1 className="mt-1 font-display text-2xl font-medium tracking-tight text-sakura-ink sm:text-3xl">
            Client Bookings
          </h1>
        </div>
        <div className="rounded-xl border border-sakura-border bg-sakura-surface p-8">
          <div className="h-4 w-40 animate-pulse rounded bg-sakura-blush" />
          <div className="mt-3 h-3 w-64 animate-pulse rounded bg-sakura-blush" />
        </div>
      </div>
    );
  }

  // Owner Authentication Gate for Bookings Tab
  if (!session) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-xs font-medium text-sakura-muted">
            Sakura Design Agency · Protected Inquiries
          </p>
          <h1 className="mt-1 font-display text-2xl font-medium tracking-tight text-sakura-ink sm:text-3xl">
            Client Bookings
          </h1>
        </div>

        <section className="mx-auto max-w-md rounded-xl border border-sakura-border bg-sakura-surface p-6 sm:p-8">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-medium text-sakura-ink">Owner Login</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-sakura-muted">
              Sign in with your Supabase owner account to view private client bookings and project inquiries.
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-sakura-cancelled/30 bg-[#FDF3F4] px-4 py-3 text-sm text-sakura-cancelled"
            >
              {authError}
            </div>
          )}

          <form onSubmit={handleSignIn} className="space-y-4" noValidate>
            <div>
              <label htmlFor="bookings-owner-email" className="block text-sm font-medium text-sakura-ink">
                Owner Email
              </label>
              <input
                id="bookings-owner-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@sakuradesign.pk"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3.5 py-2.5 text-sm text-sakura-ink placeholder:text-sakura-muted/65"
              />
            </div>

            <div>
              <label htmlFor="bookings-owner-password" className="block text-sm font-medium text-sakura-ink">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="bookings-owner-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface py-2.5 pl-3.5 pr-11 text-sm text-sakura-ink placeholder:text-sakura-muted/65"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-sakura-muted hover:bg-sakura-blush hover:text-sakura-ink"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-sakura-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sakura-accent-hover disabled:opacity-60"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              {signingIn ? 'Signing In…' : 'Sign In to Bookings'}
            </button>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-sakura-muted tabular-nums">
            {filteredBookings.length} {filteredBookings.length === 1 ? 'booking' : 'bookings'}
            {hasActiveFilters ? ` of ${bookings.length}` : ''}
            {session.user.email ? ` · ${session.user.email}` : ''}
          </p>
          <h1 className="mt-1 font-display text-2xl font-medium tracking-tight text-sakura-ink sm:text-3xl">
            Client Bookings
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchBookings}
            disabled={loadingBookings}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-sakura-border-strong bg-sakura-surface px-4 py-2 text-sm font-medium text-sakura-ink transition-colors hover:bg-sakura-blush disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-4 w-4 ${loadingBookings ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {loadingBookings ? 'Refreshing…' : 'Refresh'}
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-sakura-border-strong bg-sakura-surface px-4 py-2 text-sm font-medium text-sakura-muted transition-colors hover:bg-[#FDF3F4] hover:text-sakura-cancelled whitespace-nowrap shrink-0"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <section className="rounded-xl border border-sakura-border bg-sakura-surface p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="bookings-search" className="block text-xs font-medium text-sakura-muted">
              Search Bookings
            </label>
            <div className="relative mt-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sakura-muted"
                aria-hidden="true"
              />
              <input
                id="bookings-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by client name, email, or service…"
                className="min-h-[42px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface py-2 pl-9 pr-3 text-sm text-sakura-ink placeholder:text-sakura-muted/70"
              />
            </div>
          </div>

          <div className="sm:w-56">
            <label htmlFor="bookings-service" className="block text-xs font-medium text-sakura-muted">
              Service Filter
            </label>
            <select
              id="bookings-service"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3 py-2 text-sm text-sakura-ink"
            >
              <option value="all">All Services</option>
              {serviceOptions.map((svc) => (
                <option key={svc} value={svc}>
                  {svc}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setServiceFilter('all');
              }}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-sakura-accent transition-colors hover:bg-sakura-petal whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Clear Filters
            </button>
          )}
        </div>
      </section>

      {fetchError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-sakura-cancelled/30 bg-[#FDF3F4] px-4 py-3 text-sm text-sakura-cancelled sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{fetchError}</span>
          <button
            type="button"
            onClick={fetchBookings}
            className="min-h-[36px] self-start rounded-lg border border-sakura-cancelled/40 px-3 py-1 text-xs font-medium hover:bg-white/60 sm:self-auto"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Loading Skeletons */}
      {loadingBookings && bookings.length === 0 ? (
        <div className="grid grid-cols-1 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-sakura-border bg-sakura-surface p-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="h-5 w-44 animate-pulse rounded bg-sakura-blush" />
                <div className="h-4 w-28 animate-pulse rounded bg-sakura-blush" />
              </div>
              <div className="mt-3 h-3 w-72 animate-pulse rounded bg-sakura-blush" />
              <div className="mt-4 h-12 w-full animate-pulse rounded bg-sakura-blush" />
            </div>
          ))}
        </div>
      ) : filteredBookings.length === 0 ? (
        <section className="rounded-xl border border-dashed border-sakura-border-strong bg-sakura-surface px-6 py-14 text-center">
          <p className="font-display text-lg font-medium text-sakura-ink">
            {bookings.length === 0 ? 'No bookings received yet' : 'No matching bookings found'}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-sakura-muted">
            {bookings.length === 0
              ? 'New client inquiries submitted to your bookings table will appear here newest first.'
              : 'Try searching a different client name, email address, or service.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setServiceFilter('all');
              }}
              className="mt-5 min-h-[42px] rounded-lg border border-sakura-border-strong px-4 py-2 text-sm font-medium text-sakura-ink hover:bg-sakura-blush"
            >
              Clear Filters
            </button>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredBookings.map((booking) => {
            const mailHref = getSafeMailto(booking.email);
            const telHref = getSafeTel(booking.phone);
            return (
              <article
                key={String(booking.id)}
                className="rounded-xl border border-sakura-border bg-sakura-surface p-5 transition-colors hover:border-sakura-border-strong"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-medium text-sakura-ink">
                      {booking.client_name?.trim() || 'Unnamed Client'}
                    </h2>
                    <p className="mt-0.5 text-xs text-sakura-muted tabular-nums">
                      <span>{booking.service?.trim() || 'General Inquiry'}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatBookingTimestamp(booking.created_at)}</span>
                    </p>
                  </div>

                  <div className="sm:text-right">
                    <p className="text-xs text-sakura-muted">Budget</p>
                    <p className="font-mono text-sm font-semibold text-sakura-ink tabular-nums">
                      {formatBudget(booking.budget)}
                    </p>
                  </div>
                </div>

                <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-sakura-border pt-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-medium text-sakura-muted">Email</dt>
                    <dd className="mt-0.5 break-all text-sakura-ink">
                      {mailHref ? (
                        <a
                          href={mailHref}
                          className="text-sakura-accent hover:underline"
                        >
                          {booking.email}
                        </a>
                      ) : (
                        booking.email?.trim() || '—'
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-medium text-sakura-muted">Phone</dt>
                    <dd className="mt-0.5 font-mono text-sakura-ink tabular-nums">
                      {telHref ? (
                        <a
                          href={telHref}
                          className="text-sakura-ink hover:text-sakura-accent hover:underline"
                        >
                          {booking.phone}
                        </a>
                      ) : (
                        booking.phone?.trim() || '—'
                      )}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4 border-t border-sakura-border pt-4">
                  <p className="text-xs font-medium text-sakura-muted">Message</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-sakura-ink">
                    {booking.message?.trim() || 'No message provided.'}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
