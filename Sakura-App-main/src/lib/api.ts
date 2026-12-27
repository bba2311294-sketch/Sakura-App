import { supabase } from './supabase';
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

const TIMEZONE = 'Asia/Karachi';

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

export interface FilterQueryParams {
  preset: DatePreset;
  from?: string;
  to?: string;
  serviceId?: string;
  status?: SaleStatus | 'all';
  search?: string;
}

function getTodayPKT(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getDateRange(params: Pick<FilterQueryParams, 'preset' | 'from' | 'to'>): {
  from?: string;
  to?: string;
} {
  const today = getTodayPKT();
  const [y, m, d] = today.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));

  const fmt = (date: Date) => date.toISOString().slice(0, 10);

  switch (params.preset) {
    case 'today':
      return { from: today, to: today };
    case 'week': {
      const start = new Date(dt);
      start.setUTCDate(start.getUTCDate() - 6);
      return { from: fmt(start), to: today };
    }
    case 'year': {
      const start = new Date(Date.UTC(y, 0, 1));
      return { from: fmt(start), to: today };
    }
    case 'month': {
      const start = new Date(Date.UTC(y, m - 1, 1));
      return { from: fmt(start), to: today };
    }
    case 'custom':
      return { from: params.from, to: params.to };
    case 'all':
    default:
      return {};
  }
}

function handleAuthError(error: { message?: string; status?: number } | null) {
  if (!error) return;
  if (error.status === 401) {
    inMemoryToken = null;
    if (onUnauthorizedHandler) onUnauthorizedHandler();
  }
  throw new ApiError(error.message || 'Database error. Please try again.', error.status || 400);
}

function mapService(row: any): Service {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    currentPrice: Number(row.current_price),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  } as Service;
}

function mapSale(row: any): Sale {
  const items = (row.sale_items ?? []).map((item: any) => ({
    id: item.id,
    serviceId: item.service_id,
    serviceName: item.service_name ?? item.service_name_snapshot ?? '',
    serviceNameSnapshot: item.service_name ?? item.service_name_snapshot ?? '',
    unitPrice: Number(item.unit_price ?? item.price ?? 0),
    quantity: Number(item.quantity ?? 1),
    lineTotal: Number(item.line_total ?? (item.price ?? 0) * (item.quantity ?? 1)),
  }));

  const discountVal = Number(row.discount ?? row.discount_amount ?? 0);
  const taxVal = Number(row.tax ?? 0);
  const addonPriceVal = Number(row.addon_price ?? 0);
  const unitPriceVal =
    row.unit_price !== null && row.unit_price !== undefined
      ? Number(row.unit_price)
      : undefined;

  return {
    id: row.id,
    saleNumber: row.sale_number || String(row.id).slice(0, 8),
    quoteNumber: row.quote_number ?? undefined,
    quote_number: row.quote_number ?? undefined,
    saleDate: row.sale_date ? String(row.sale_date).slice(0, 10) : '',
    status: row.status,
    serviceName: row.service_name ?? undefined,
    service_name: row.service_name ?? undefined,
    addonName: row.addon_name ?? undefined,
    addon_name: row.addon_name ?? undefined,
    addonPrice: addonPriceVal,
    addon_price: addonPriceVal,
    quantity: row.quantity !== null && row.quantity !== undefined ? Number(row.quantity) : undefined,
    unitPrice: unitPriceVal,
    unit_price: unitPriceVal,
    subtotalAmount: Number(row.subtotal_amount ?? 0),
    discountAmount: discountVal,
    discount: discountVal,
    tax: taxVal,
    totalAmount: Number(row.total_amount ?? 0),
    notes: row.notes ?? '',
    clientRequestId: row.client_request_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items,
  } as unknown as Sale;
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function escapeCsv(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export const api = {
  getAuthStatus: async (): Promise<AuthStatus & { timezone: string; today: string }> => {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      inMemoryToken = data.session.access_token;
    }
    return {
      needsSetup: false,
      envConfigured: true,
      isConfigured: true,
      hasOwner: true,
      isAuthenticated: Boolean(data.session),
      timezone: TIMEZONE,
      today: getTodayPKT(),
    } as AuthStatus & { timezone: string; today: string };
  },

  setupOwner: async (email: string, password: string): Promise<{ token: string; user: AuthUser }> => {
    return api.login(email, password);
  },

  login: async (email: string, password: string): Promise<{ token: string; user: AuthUser }> => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) {
      throw new ApiError(error?.message || 'Invalid email or password.', 401);
    }
    inMemoryToken = data.session.access_token;
    return {
      token: data.session.access_token,
      user: {
        id: data.user.id,
        email: data.user.email || email,
        role: 'owner',
      } as AuthUser,
    };
  },

  logout: async (): Promise<{ ok: boolean }> => {
    await supabase.auth.signOut();
    inMemoryToken = null;
    return { ok: true };
  },

  getMe: async (): Promise<{ user: AuthUser; timezone: string; today: string }> => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      inMemoryToken = null;
      if (onUnauthorizedHandler) onUnauthorizedHandler();
      throw new ApiError('Session expired. Please sign in again.', 401);
    }
    return {
      user: {
        id: data.user.id,
        email: data.user.email || '',
        role: 'owner',
      } as AuthUser,
      timezone: TIMEZONE,
      today: getTodayPKT(),
    };
  },

  getServices: async (): Promise<{ services: Service[] }> => {
    const { data, error } = await supabase
      .from('services')
      .select('*')
      .order('name', { ascending: true });
    if (error) handleAuthError(error);
    return { services: (data ?? []).map(mapService) };
  },

  createService: async (payload: ServiceInput): Promise<{ service: Service }> => {
    const anyPayload = payload as any;
    const { data, error } = await supabase
      .from('services')
      .insert({
        name: anyPayload.name,
        description: anyPayload.description ?? '',
        current_price: Number(anyPayload.currentPrice ?? anyPayload.current_price ?? 0),
        is_active: anyPayload.isActive ?? anyPayload.is_active ?? true,
      })
      .select()
      .single();
    if (error) handleAuthError(error);
    return { service: mapService(data) };
  },

  updateService: async (id: string, payload: Partial<ServiceInput>): Promise<{ service: Service }> => {
    const anyPayload = payload as any;
    const updates: Record<string, unknown> = {};
    if (anyPayload.name !== undefined) updates.name = anyPayload.name;
    if (anyPayload.description !== undefined) updates.description = anyPayload.description;
    if (anyPayload.currentPrice !== undefined) updates.current_price = Number(anyPayload.currentPrice);
    if (anyPayload.current_price !== undefined) updates.current_price = Number(anyPayload.current_price);
    if (anyPayload.isActive !== undefined) updates.is_active = Boolean(anyPayload.isActive);
    if (anyPayload.is_active !== undefined) updates.is_active = Boolean(anyPayload.is_active);

    const { data, error } = await supabase
      .from('services')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    if (error) handleAuthError(error);
    return { service: mapService(data) };
  },

  getSales: async (params: FilterQueryParams): Promise<{ sales: Sale[] }> => {
    const range = getDateRange(params);
    let query = supabase
      .from('sales')
      .select('*, sale_items(*)')
      .order('sale_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (range.from) query = query.gte('sale_date', range.from);
    if (range.to) query = query.lte('sale_date', range.to);
    if (params.status && params.status !== 'all') query = query.ilike('status', params.status);

    const { data, error } = await query;
    if (error) handleAuthError(error);

    let sales = (data ?? []).map(mapSale);

    if (params.serviceId && params.serviceId !== 'all') {
      const targetId = params.serviceId;
      const { data: svc } = await supabase
        .from('services')
        .select('name')
        .eq('id', targetId)
        .maybeSingle();

      const targetName = (svc?.name ?? targetId).toLowerCase();

      sales = sales.filter(
        (s: any) =>
          (s.serviceName ?? '').toLowerCase().includes(targetName) ||
          (s.items ?? []).some(
            (i: any) =>
              i.serviceId === targetId ||
              (i.serviceName ?? '').toLowerCase().includes(targetName)
          ) ||
          (s.notes ?? '').toLowerCase().includes(targetName)
      );
    }

    if (params.search && params.search.trim()) {
      const q = params.search.trim().toLowerCase();
      sales = sales.filter((s: any) => {
        const inNumber = (s.saleNumber ?? '').toLowerCase().includes(q);
        const inQuote = (s.quoteNumber ?? '').toLowerCase().includes(q);
        const inService = (s.serviceName ?? '').toLowerCase().includes(q);
        const inAddon = (s.addonName ?? '').toLowerCase().includes(q);
        const inDate = (s.saleDate ?? '').toLowerCase().includes(q);
        const inNotes = (s.notes ?? '').toLowerCase().includes(q);
        const inItems = (s.items ?? []).some((i: any) =>
          (i.serviceName ?? '').toLowerCase().includes(q)
        );
        return inNumber || inQuote || inService || inAddon || inDate || inNotes || inItems;
      });
    }

    return { sales };
  },

  createSale: async (
    payload: SaleInput
  ): Promise<{ sale: Sale; duplicatePrevented?: boolean }> => {
    const p = payload as any;
    const rawItems: any[] = p.items ?? [];

    const serviceIds = rawItems.map((i) => i.serviceId ?? i.service_id);
    const { data: svcRows, error: svcErr } = await supabase
      .from('services')
      .select('*')
      .in('id', serviceIds);
    if (svcErr) handleAuthError(svcErr);
    const svcMap = new Map((svcRows ?? []).map((s: any) => [s.id, s]));

    const computedItems = rawItems.map((i) => {
      const serviceId = i.serviceId ?? i.service_id;
      const svc = svcMap.get(serviceId);
      const unitPrice = Number(i.unitPrice ?? i.unit_price ?? svc?.current_price ?? 0);
      const quantity = Number(i.quantity ?? 1);
      const lineTotal = Math.round(unitPrice * quantity * 100) / 100;
      return {
        service_id: serviceId,
        service_name_snapshot: i.serviceName ?? svc?.name ?? 'Design Service',
        unit_price: unitPrice,
        quantity,
        line_total: lineTotal,
      };
    });

    const subtotal =
      Math.round(computedItems.reduce((sum, i) => sum + i.line_total, 0) * 100) / 100;
    const discount = Math.min(
      subtotal,
      Math.max(0, Number(p.discountAmount ?? p.discount_amount ?? 0))
    );
    const total = Math.round((subtotal - discount) * 100) / 100;

    const saleNumber = `SAK-${Date.now().toString().slice(-6)}`;
    const { data: saleRow, error: saleErr } = await supabase
      .from('sales')
      .insert({
        sale_number: saleNumber,
        sale_date: p.saleDate ?? p.sale_date ?? getTodayPKT(),
        status: p.status ?? 'Completed',
        subtotal_amount: subtotal,
        discount_amount: discount,
        total_amount: total,
        notes: p.notes ?? '',
        client_request_id: p.clientRequestId ?? p.client_request_id ?? null,
      })
      .select()
      .single();

    if (saleErr) {
      if (saleErr.code === '23505' && (p.clientRequestId || p.client_request_id)) {
        const { data: existing } = await supabase
          .from('sales')
          .select('*, sale_items(*)')
          .eq('client_request_id', p.clientRequestId ?? p.client_request_id)
          .single();
        if (existing) {
          return { sale: mapSale(existing), duplicatePrevented: true };
        }
      }
      handleAuthError(saleErr);
    }

    const itemsToInsert = computedItems.map((ci) => ({ ...ci, sale_id: saleRow.id }));
    const { data: insertedItems, error: itemsErr } = await supabase
      .from('sale_items')
      .insert(itemsToInsert)
      .select();
    if (itemsErr) handleAuthError(itemsErr);

    return { sale: mapSale({ ...saleRow, sale_items: insertedItems ?? [] }) };
  },

  updateSale: async (id: string, payload: SaleInput): Promise<{ sale: Sale }> => {
    const p = payload as any;
    const rawItems: any[] = p.items ?? [];

    const serviceIds = rawItems.map((i) => i.serviceId ?? i.service_id);
    const { data: svcRows } = await supabase.from('services').select('*').in('id', serviceIds);
    const svcMap = new Map((svcRows ?? []).map((s: any) => [s.id, s]));

    const computedItems = rawItems.map((i) => {
      const serviceId = i.serviceId ?? i.service_id;
      const svc = svcMap.get(serviceId);
      const unitPrice = Number(i.unitPrice ?? i.unit_price ?? svc?.current_price ?? 0);
      const quantity = Number(i.quantity ?? 1);
      const lineTotal = Math.round(unitPrice * quantity * 100) / 100;
      return {
        sale_id: id,
        service_id: serviceId,
        service_name_snapshot: i.serviceName ?? svc?.name ?? 'Design Service',
        unit_price: unitPrice,
        quantity,
        line_total: lineTotal,
      };
    });

    const subtotal =
      Math.round(computedItems.reduce((sum, i) => sum + i.line_total, 0) * 100) / 100;
    const discount = Math.min(
      subtotal,
      Math.max(0, Number(p.discountAmount ?? p.discount_amount ?? 0))
    );
    const total = Math.round((subtotal - discount) * 100) / 100;

    const { data: saleRow, error: saleErr } = await supabase
      .from('sales')
      .update({
        sale_date: p.saleDate ?? p.sale_date,
        status: p.status,
        subtotal_amount: subtotal,
        discount_amount: discount,
        total_amount: total,
        notes: p.notes ?? '',
      })
      .eq('id', id)
      .select()
      .single();
    if (saleErr) handleAuthError(saleErr);

    await supabase.from('sale_items').delete().eq('sale_id', id);
    const { data: insertedItems, error: itemsErr } = await supabase
      .from('sale_items')
      .insert(computedItems)
      .select();
    if (itemsErr) handleAuthError(itemsErr);

    return { sale: mapSale({ ...saleRow, sale_items: insertedItems ?? [] }) };
  },

  deleteSale: async (id: string): Promise<{ ok: boolean }> => {
    const { error } = await supabase.from('sales').delete().eq('id', id);
    if (error) handleAuthError(error);
    return { ok: true };
  },

  getAnalytics: async (
    params: Omit<FilterQueryParams, 'status' | 'search'>
  ): Promise<AnalyticsResponse> => {
    const [{ sales: allSales }, { services }] = await Promise.all([
      api.getSales({ ...params, status: 'all' }),
      api.getServices(),
    ]);

    const completedSales = allSales.filter((s: any) => s.status === 'Completed');
    const pendingSales = allSales.filter((s: any) => s.status === 'Pending');
    const cancelledSales = allSales.filter((s: any) => s.status === 'Cancelled');

    const totalRevenue = completedSales.reduce((sum: number, s: any) => sum + (s.totalAmount || 0), 0);
    const pendingAmount = pendingSales.reduce((sum: number, s: any) => sum + (s.totalAmount || 0), 0);
    const totalSales = completedSales.length;
    const averageSaleValue = totalSales > 0 ? Math.round((totalRevenue / totalSales) * 100) / 100 : 0;

    let servicesSold = 0;
    const byDate = new Map<string, number>();
    const byMonth = new Map<string, number>();
    const byYear = new Map<string, number>();
    const byService = new Map<
      string,
      { serviceId: string; serviceName: string; revenue: number; quantitySold: number; salesIds: Set<string> }
    >();

    for (const s of completedSales as any[]) {
      const dateStr = String(s.saleDate ?? '').slice(0, 10);
      const monthStr = dateStr.slice(0, 7);
      const yearStr = dateStr.slice(0, 4);

      if (dateStr) byDate.set(dateStr, (byDate.get(dateStr) ?? 0) + s.totalAmount);
      if (monthStr) byMonth.set(monthStr, (byMonth.get(monthStr) ?? 0) + s.totalAmount);
      if (yearStr) byYear.set(yearStr, (byYear.get(yearStr) ?? 0) + s.totalAmount);

      for (const item of s.items ?? []) {
        servicesSold += item.quantity;
        const key = item.serviceId || item.serviceName || 'unknown';
        const svc = byService.get(key) ?? {
          serviceId: key,
          serviceName: item.serviceName || 'Design Service',
          revenue: 0,
          quantitySold: 0,
          salesIds: new Set<string>(),
        };
        svc.revenue += item.lineTotal;
        svc.quantitySold += item.quantity;
        svc.salesIds.add(s.id);
        byService.set(key, svc);
      }
    }

    const dailyRevenue = Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, revenue]) => ({ label, revenue }));

    const monthlyRevenue = Array.from(byMonth.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, revenue]) => ({ label, revenue }));

    const monthlyRevenue = Array.from(byMonth.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, revenue]) => ({ label, revenue }));

    const yearlyRevenue = Array.from(byYear.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, revenue]) => ({ label, revenue }));

    const servicePerformance = Array.from(byService.values())
      .map((s) => ({
        serviceId: s.serviceId,
        serviceName: s.serviceName,
        revenue: s.revenue,
        quantitySold: s.quantitySold,
        salesCount: s.salesIds.size,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    return {
      summary: {
        totalRevenue,
        totalSales,
        servicesSold,
        averageSaleValue,
        activeServices: services.filter((s) => s.isActive).length,
        pendingSales: pendingSales.length,
        pendingAmount,
        cancelledSales: cancelledSales.length,
      },
      dailyRevenue,
      monthlyRevenue,
      yearlyRevenue,
      servicePerformance,
    } as unknown as AnalyticsResponse;
  },

  exportSalesCsv: async (params: FilterQueryParams): Promise<void> => {
    const { sales } = await api.getSales(params);
    const header = [
      'Sale ID',
      'Quote #',
      'Date',
      'Service Name',
      'Qty',
      'Unit Price (PKR)',
      'Add-on',
      'Add-on Price (PKR)',
      'Discount (PKR)',
      'Tax (PKR)',
      'Total (PKR)',
      'Status',
    ];
    const rows = (sales as any[]).map((s) =>
      [
        s.saleNumber,
        s.quoteNumber ?? '',
        String(s.saleDate ?? '').slice(0, 10),
        s.serviceName ?? '',
        s.quantity ?? 1,
        s.unitPrice ?? 0,
        s.addonName ?? '',
        s.addonPrice ?? 0,
        s.discountAmount ?? 0,
        s.tax ?? 0,
        s.totalAmount ?? 0,
        s.status,
      ]
        .map(escapeCsv)
        .join(',')
    );
    triggerDownload(
      [header.join(','), ...rows].join('\n'),
      'sakura-sales.csv',
      'text/csv;charset=utf-8;'
    );
  },

  exportReportCsv: async (params: Omit<FilterQueryParams, 'status' | 'search'>): Promise<void> => {
    const analytics = (await api.getAnalytics(params)) as any;
    const header = ['Service', 'Quantity', 'Revenue (PKR)'];
    const rows = (analytics.serviceBreakdown ?? []).map((r: any) =>
      [r.serviceName, r.quantity, r.revenue].map(escapeCsv).join(',')
    );
    triggerDownload(
      [header.join(','), ...rows].join('\n'),
      'sakura-report.csv',
      'text/csv;charset=utf-8;'
    );
  },

  downloadBackup: async (): Promise<void> => {
    const [{ services }, { sales }] = await Promise.all([
      api.getServices(),
      api.getSales({ preset: 'all' as DatePreset }),
    ]);
    const payload = { exportedAt: new Date().toISOString(), services, sales };
    triggerDownload(JSON.stringify(payload, null, 2), 'sakura-backup.json', 'application/json');
  },
};
