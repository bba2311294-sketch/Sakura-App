import type {
  AnalyticsResponse,
  AuthUser,
  Sale,
  SaleInput,
  SaleItem,
  Service,
  ServiceInput,
} from '../types/domain';
import {
  APP_TIMEZONE,
  getKarachiTimestamp,
  getKarachiToday,
  roundPkr,
} from '../utils/format';
import {
  buildAnalytics,
  buildReportCsv,
  buildSalesCsv,
  filterSales,
  type SaleFilters,
} from '../utils/finance';
import { supabase } from './supabase';

interface DbServiceRow {
  id: string;
  name: string;
  description: string;
  current_price: number | string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface DbSaleItemRow {
  id: string;
  sale_id: string;
  service_id: string;
  service_name_snapshot: string;
  unit_price: number | string;
  quantity: number;
  line_total: number | string;
}

interface DbSaleRow {
  id: string;
  sale_number: string;
  sale_date: string;
  status: Sale['status'];
  subtotal_amount: number | string;
  discount_amount: number | string;
  total_amount: number | string;
  notes: string;
  client_request_id?: string | null;
  created_at: string;
  updated_at: string;
  sale_items?: DbSaleItemRow[];
}

function getClient() {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
  return supabase;
}

function mapService(row: DbServiceRow): Service {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    currentPrice: Number(row.current_price),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSaleItem(row: DbSaleItemRow): SaleItem {
  return {
    id: row.id,
    saleId: row.sale_id,
    serviceId: row.service_id,
    serviceNameSnapshot: row.service_name_snapshot,
    unitPrice: Number(row.unit_price),
    quantity: Number(row.quantity),
    lineTotal: Number(row.line_total),
  };
}

function mapSale(row: DbSaleRow): Sale {
  return {
    id: row.id,
    saleNumber: row.sale_number,
    saleDate: row.sale_date,
    status: row.status,
    subtotalAmount: Number(row.subtotal_amount),
    discountAmount: Number(row.discount_amount),
    totalAmount: Number(row.total_amount),
    notes: row.notes ?? '',
    clientRequestId: row.client_request_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: (row.sale_items ?? []).map(mapSaleItem),
  };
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

async function fetchAllServices(): Promise<Service[]> {
  const client = getClient();
  const { data, error } = await client
    .from('services')
    .select('id, name, description, current_price, is_active, created_at, updated_at')
    .order('name', { ascending: true });
  if (error) {
    throw new Error(error.message || 'Unable to load design services.');
  }
  return (data as DbServiceRow[]).map(mapService);
}

async function fetchAllSales(): Promise<Sale[]> {
  const client = getClient();
  const { data, error } = await client
    .from('sales')
    .select(
      'id, sale_number, sale_date, status, subtotal_amount, discount_amount, total_amount, notes, client_request_id, created_at, updated_at, sale_items (id, sale_id, service_id, service_name_snapshot, unit_price, quantity, line_total)',
    )
    .order('sale_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) {
    throw new Error(error.message || 'Unable to load sales records.');
  }
  return (data as DbSaleRow[]).map(mapSale);
}

async function verifyOwnerRecord(userId: string, fallbackEmail: string): Promise<AuthUser> {
  const client = getClient();
  const { data, error } = await client
    .from('owner_accounts')
    .select('email, role')
    .eq('auth_user_id', userId)
    .maybeSingle();

  if (error || !data || data.role !== 'owner') {
    await client.auth.signOut();
    throw new Error(
      'This account is not authorised as the Sakura agency owner. Register its UUID in public.owner_accounts.',
    );
  }
  return { email: data.email || fallbackEmail, role: 'owner' };
}

export const supabaseApi = {
  async getSessionUser(): Promise<AuthUser | null> {
    const client = getClient();
    const { data, error } = await client.auth.getSession();
    if (error || !data.session?.user) return null;
    try {
      return await verifyOwnerRecord(data.session.user.id, data.session.user.email ?? '');
    } catch {
      return null;
    }
  },

  async login(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
    const client = getClient();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) {
      throw new Error(error?.message || 'Invalid owner email or password.');
    }
    const user = await verifyOwnerRecord(data.user.id, data.user.email ?? email);
    return { token: data.session.access_token, user };
  },

  async logout(): Promise<{ ok: boolean }> {
    const client = getClient();
    await client.auth.signOut();
    return { ok: true };
  },

  getServices: async (): Promise<{ services: Service[] }> => {
    const services = await fetchAllServices();
    return { services };
  },

  async createService(payload: ServiceInput): Promise<{ service: Service }> {
    const client = getClient();
    const { data, error } = await client
      .from('services')
      .insert({
        name: payload.name.trim(),
        description: (payload.description ?? '').trim(),
        current_price: roundPkr(payload.currentPrice),
        is_active: payload.isActive ?? true,
      })
      .select('id, name, description, current_price, is_active, created_at, updated_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new Error('A design service with that name already exists.');
      }
      throw new Error(error.message || 'Unable to save service.');
    }
    return { service: mapService(data as DbServiceRow) };
  },

  async updateService(id: string, payload: Partial<ServiceInput>): Promise<{ service: Service }> {
    const client = getClient();
    const updates: Record<string, unknown> = {};
    if (payload.name !== undefined) updates.name = payload.name.trim();
    if (payload.description !== undefined) updates.description = payload.description.trim();
    if (payload.currentPrice !== undefined) updates.current_price = roundPkr(payload.currentPrice);
    if (payload.isActive !== undefined) updates.is_active = payload.isActive;

    const { data, error } = await client
      .from('services')
      .update(updates)
      .eq('id', id)
      .select('id, name, description, current_price, is_active, created_at, updated_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new Error('Another service already uses that name.');
      }
      throw new Error(error.message || 'Unable to update service.');
    }
    return { service: mapService(data as DbServiceRow) };
  },

  async getSales(filters: SaleFilters): Promise<{ sales: Sale[] }> {
    const all = await fetchAllSales();
    const filtered = filterSales(all, filters).sort(
      (a, b) => b.saleDate.localeCompare(a.saleDate) || b.createdAt.localeCompare(a.createdAt),
    );
    return { sales: filtered };
  },

  async createSale(payload: SaleInput): Promise<{ sale: Sale; duplicatePrevented?: boolean }> {
    const client = getClient();
    const { data, error } = await client.rpc('create_sakura_sale', {
      p_sale_date: payload.saleDate,
      p_status: payload.status,
      p_discount_amount: roundPkr(payload.discountAmount),
      p_notes: (payload.notes ?? '').trim(),
      p_client_request_id: payload.clientRequestId ?? null,
      p_items: payload.items.map((item) => ({
        service_id: item.serviceId,
        unit_price: roundPkr(item.unitPrice),
        quantity: item.quantity,
      })),
    });

    if (error) {
      throw new Error(error.message || 'Unable to record sale.');
    }
    const result = data as { sale_id: string; duplicate?: boolean };
    const { data: saleRow, error: fetchError } = await client
      .from('sales')
      .select(
        'id, sale_number, sale_date, status, subtotal_amount, discount_amount, total_amount, notes, client_request_id, created_at, updated_at, sale_items (id, sale_id, service_id, service_name_snapshot, unit_price, quantity, line_total)',
      )
      .eq('id', result.sale_id)
      .single();

    if (fetchError || !saleRow) {
      throw new Error(fetchError?.message || 'Sale saved but could not reload record.');
    }
    return { sale: mapSale(saleRow as DbSaleRow), duplicatePrevented: Boolean(result.duplicate) };
  },

  async updateSale(id: string, payload: SaleInput): Promise<{ sale: Sale }> {
    const client = getClient();
    const { error } = await client.rpc('update_sakura_sale', {
      p_sale_id: id,
      p_sale_date: payload.saleDate,
      p_status: payload.status,
      p_discount_amount: roundPkr(payload.discountAmount),
      p_notes: (payload.notes ?? '').trim(),
      p_items: payload.items.map((item) => ({
        service_id: item.serviceId,
        unit_price: roundPkr(item.unitPrice),
        quantity: item.quantity,
      })),
    });

    if (error) {
      throw new Error(error.message || 'Unable to update sale.');
    }

    const { data: saleRow, error: fetchError } = await client
      .from('sales')
      .select(
        'id, sale_number, sale_date, status, subtotal_amount, discount_amount, total_amount, notes, client_request_id, created_at, updated_at, sale_items (id, sale_id, service_id, service_name_snapshot, unit_price, quantity, line_total)',
      )
      .eq('id', id)
      .single();

    if (fetchError || !saleRow) {
      throw new Error(fetchError?.message || 'Sale updated but could not reload record.');
    }
    return { sale: mapSale(saleRow as DbSaleRow) };
  },

  async deleteSale(id: string): Promise<{ ok: boolean }> {
    const client = getClient();
    const { error } = await client.from('sales').delete().eq('id', id);
    if (error) {
      throw new Error(error.message || 'Unable to delete sale.');
    }
    return { ok: true };
  },

  async getAnalytics(filters: Omit<SaleFilters, 'status' | 'search'>): Promise<AnalyticsResponse> {
    const [services, sales] = await Promise.all([fetchAllServices(), fetchAllSales()]);
    return buildAnalytics(sales, services, filters);
  },

  async exportSalesCsv(filters: SaleFilters): Promise<void> {
    const { sales } = await this.getSales(filters);
    const csv = buildSalesCsv(sales);
    triggerDownload(`\uFEFF${csv}`, `sakura-sales-${getKarachiToday()}.csv`, 'text/csv;charset=utf-8');
  },

  async exportReportCsv(filters: Omit<SaleFilters, 'status' | 'search'>): Promise<void> {
    const analytics = await this.getAnalytics(filters);
    const csv = buildReportCsv(analytics);
    triggerDownload(
      `\uFEFF${csv}`,
      `sakura-report-${getKarachiToday()}.csv`,
      'text/csv;charset=utf-8',
    );
  },

  async downloadBackup(): Promise<void> {
    const [services, sales] = await Promise.all([fetchAllServices(), fetchAllSales()]);
    const saleItems = sales.flatMap((s) => s.items);
    const backup = {
      exportedAt: getKarachiTimestamp(),
      timezone: APP_TIMEZONE,
      business: 'Sakura Design Agency',
      services,
      sales: sales.map(({ items: _items, ...rest }) => rest),
      saleItems,
    };
    triggerDownload(
      JSON.stringify(backup, null, 2),
      `sakura-backup-${getKarachiToday()}.json`,
      'application/json;charset=utf-8',
    );
  },
};
