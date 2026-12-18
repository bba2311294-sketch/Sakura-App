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

let inMemoryToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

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
    throw new ApiError('Unable to reach the server. Please check your connection and try again.', 0);
  }

  if (response.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/setup') {
    inMemoryToken = null;
    if (onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
  }

  if (!response.ok) {
    let message = 'Something went wrong. Please try again.';
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload?.error) message = payload.error;
    } catch {
      // Keep fallback message
    }
    throw new ApiError(message, response.status);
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
  getAuthStatus: () => request<AuthStatus & { timezone: string; today: string }>('/api/auth/status'),

  setupOwner: (email: string, password: string) =>
    request<{ token: string; user: AuthUser }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getMe: () => request<{ user: AuthUser; timezone: string; today: string }>('/api/auth/me'),

  getServices: () => request<{ services: Service[] }>('/api/services'),

  createService: (payload: ServiceInput) =>
    request<{ service: Service }>('/api/services', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateService: (id: string, payload: Partial<ServiceInput>) =>
    request<{ service: Service }>(`/api/services/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getSales: (params: FilterQueryParams) =>
    request<{ sales: Sale[] }>(`/api/sales?${toQueryString(params)}`),

  createSale: (payload: SaleInput) =>
    request<{ sale: Sale; duplicatePrevented?: boolean }>('/api/sales', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSale: (id: string, payload: SaleInput) =>
    request<{ sale: Sale }>(`/api/sales/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteSale: (id: string) =>
    request<{ ok: boolean }>(`/api/sales/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getAnalytics: (params: Omit<FilterQueryParams, 'status' | 'search'>) =>
    request<AnalyticsResponse>(`/api/analytics?${toQueryString(params)}`),

  exportSalesCsv: (params: FilterQueryParams) =>
    downloadAuthenticatedFile(`/api/sales/export?${toQueryString(params)}`, 'sakura-sales.csv'),

  exportReportCsv: (params: Omit<FilterQueryParams, 'status' | 'search'>) =>
    downloadAuthenticatedFile(`/api/reports/export?${toQueryString(params)}`, 'sakura-report.csv'),

  downloadBackup: () => downloadAuthenticatedFile('/api/backup', 'sakura-backup.json'),
};
