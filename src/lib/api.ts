import type {
  AnalyticsResponse,
  AuthStatus,
  AuthUser,
  DatePreset,
  Sale,
  SaleInput,
  SaleStatus,
  Service,
  ServiceInput,
} from '../types/domain';
import { APP_TIMEZONE, getKarachiToday } from '../utils/format';
import { isSupabaseConfigured } from './supabase';
import { supabaseApi } from './supabaseApi';

let inMemoryToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export { isSupabaseConfigured };

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setOnUnauthorized(handler: (() => void) | null) {
  onUnauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function wrapSupabase<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      err instanceof Error ? err.message : 'Database request failed. Please try again.',
      400,
    );
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, { ...options, headers });
  } catch {
    throw new ApiError(
      'Unable to reach the server. Please check your connection and try again.',
      0,
    );
  }

  const contentType = response.headers.get('content-type') ?? '';

  if (response.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/setup') {
    inMemoryToken = null;
    if (onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
  }

  if (!response.ok) {
    if (!contentType.includes('application/json') && path === '/api/auth/status') {
      throw new ApiError(
        'Database connection not configured for this Netlify deployment. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Netlify → Site configuration → Environment variables, run supabase/schema.sql in Supabase, then trigger a redeploy.',
        503,
      );
    }
    let message = 'Something went wrong. Please try again.';
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload?.error) message = payload.error;
    } catch {
      // Keep fallback message
    }
    throw new ApiError(message, response.status);
  }

  if (!contentType.includes('application/json')) {
    if (path === '/api/auth/status') {
      throw new ApiError(
        'Database connection not configured for this Netlify deployment. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Netlify → Site configuration → Environment variables, run supabase/schema.sql in Supabase, then trigger a redeploy.',
        503,
      );
    }
    throw new ApiError('Unexpected non-JSON response from server.', 500);
  }

  return (await response.json()) as T;
}

export interface FilterQueryParams {
  preset: DatePreset;
  from?: string;
  to?: string;
  serviceId?: string;
  status?: SaleStatus | 'all';
  search?: string;
}

function toQueryString(params: FilterQueryParams): string {
  const sp = new URLSearchParams();
  sp.set('preset', params.preset);
  if (params.preset === 'custom') {
    if (params.from) sp.set('from', params.from);
    if (params.to) sp.set('to', params.to);
  }
  if (params.serviceId && params.serviceId !== 'all') {
    sp.set('serviceId', params.serviceId);
  }
  if (params.status && params.status !== 'all') {
    sp.set('status', params.status);
  }
  if (params.search && params.search.trim()) {
    sp.set('search', params.search.trim());
  }
  return sp.toString();
}

async function downloadAuthenticatedFile(path: string, fallbackName: string): Promise<void> {
  const headers = new Headers();
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  const response = await fetch(path, { headers });
  if (response.status === 401) {
    inMemoryToken = null;
    if (onUnauthorizedHandler) onUnauthorizedHandler();
    throw new ApiError('Session expired. Please sign in again.', 401);
  }
  if (!response.ok) {
    let msg = 'Export failed. Please try again.';
    try {
      const data = (await response.json()) as { error?: string };
      if (data?.error) msg = data.error;
    } catch {
      // Ignore
    }
    throw new ApiError(msg, response.status);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? fallbackName;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  getAuthStatus: async (): Promise<AuthStatus & { timezone: string; today: string }> => {
    if (isSupabaseConfigured) {
      return {
        needsSetup: false,
        envConfigured: true,
        timezone: APP_TIMEZONE,
        today: getKarachiToday(),
      };
    }
    return request<AuthStatus & { timezone: string; today: string }>('/api/auth/status');
  },

  getExistingSessionUser: async (): Promise<AuthUser | null> => {
    if (!isSupabaseConfigured) return null;
    return supabaseApi.getSessionUser();
  },

  setupOwner: (email: string, password: string) => {
    if (isSupabaseConfigured) {
      return Promise.reject(
        new ApiError(
          'Create your owner account inside Supabase → Authentication → Users.',
          400,
        ),
      );
    }
    return request<{ token: string; user: AuthUser }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  login: (email: string, password: string) => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.login(email, password));
    }
    return request<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  logout: () => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.logout());
    }
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  getMe: () => request<{ user: AuthUser; timezone: string; today: string }>('/api/auth/me'),

  getServices: () => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.getServices());
    }
    return request<{ services: Service[] }>('/api/services');
  },

  createService: (payload: ServiceInput) => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.createService(payload));
    }
    return request<{ service: Service }>('/api/services', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateService: (id: string, payload: Partial<ServiceInput>) => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.updateService(id, payload));
    }
    return request<{ service: Service }>(`/api/services/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  getSales: (params: FilterQueryParams) => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.getSales(params));
    }
    return request<{ sales: Sale[] }>(`/api/sales?${toQueryString(params)}`);
  },

  createSale: (payload: SaleInput) => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.createSale(payload));
    }
    return request<{ sale: Sale; duplicatePrevented?: boolean }>('/api/sales', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateSale: (id: string, payload: SaleInput) => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.updateSale(id, payload));
    }
    return request<{ sale: Sale }>(`/api/sales/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteSale: (id: string) => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.deleteSale(id));
    }
    return request<{ ok: boolean }>(`/api/sales/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getAnalytics: (params: Omit<FilterQueryParams, 'status' | 'search'>) => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.getAnalytics(params));
    }
    return request<AnalyticsResponse>(`/api/analytics?${toQueryString(params)}`);
  },

  exportSalesCsv: (params: FilterQueryParams) => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.exportSalesCsv(params));
    }
    return downloadAuthenticatedFile(`/api/sales/export?${toQueryString(params)}`, 'sakura-sales.csv');
  },

  exportReportCsv: (params: Omit<FilterQueryParams, 'status' | 'search'>) => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.exportReportCsv(params));
    }
    return downloadAuthenticatedFile(
      `/api/reports/export?${toQueryString(params)}`,
      'sakura-report.csv',
    );
  },

  downloadBackup: () => {
    if (isSupabaseConfigured) {
      return wrapSupabase(() => supabaseApi.downloadBackup());
    }
    return downloadAuthenticatedFile('/api/backup', 'sakura-backup.json');
  },
};
