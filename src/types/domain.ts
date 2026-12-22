export type SaleStatus = 'Completed' | 'Pending' | 'Cancelled';

export type DatePreset = 'all' | 'today' | 'week' | 'month' | 'year' | 'custom';

export interface Service {
  id: string;
  name: string;
  description: string;
  currentPrice: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SaleItem {
  id: string;
  saleId: string;
  serviceId: string;
  serviceNameSnapshot: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface Sale {
  id: string;
  saleNumber: string;
  saleDate: string; // YYYY-MM-DD in Asia/Karachi
  status: SaleStatus;
  subtotalAmount: number;
  discountAmount: number;
  totalAmount: number;
  notes: string;
  clientRequestId?: string;
  createdAt: string;
  updatedAt: string;
  items: SaleItem[];
}

export interface AuthStatus {
  needsSetup: boolean;
  envConfigured: boolean;
}

export interface AuthUser {
  email: string;
  role: 'owner';
}

export interface DashboardSummary {
  totalRevenue: number;
  totalSales: number;
  servicesSold: number;
  activeServices: number;
  pendingSales: number;
  cancelledSales: number;
  pendingAmount: number;
  averageSaleValue: number;
}

export interface RevenuePoint {
  label: string;
  key: string;
  revenue: number;
  salesCount: number;
  quantity: number;
}

export interface ServicePerformance {
  serviceId: string;
  serviceName: string;
  revenue: number;
  quantitySold: number;
  salesCount: number;
  isActive: boolean;
}

export interface PeriodComparison {
  currentLabel: string;
  previousLabel: string;
  currentRevenue: number;
  previousRevenue: number;
  currentSales: number;
  previousSales: number;
  currentQuantity: number;
  previousQuantity: number;
  revenueChangePercent: number | null;
  salesChangePercent: number | null;
  quantityChangePercent: number | null;
}

export interface AnalyticsResponse {
  timezone: string;
  range: {
    preset: DatePreset;
    from: string | null;
    to: string | null;
  };
  summary: DashboardSummary;
  dailyRevenue: RevenuePoint[];
  monthlyRevenue: RevenuePoint[];
  yearlyRevenue: RevenuePoint[];
  servicePerformance: ServicePerformance[];
  comparison: PeriodComparison;
}

export interface ServiceInput {
  name: string;
  description?: string;
  currentPrice: number;
  isActive?: boolean;
}

export interface SaleItemInput {
  serviceId: string;
  unitPrice: number;
  quantity: number;
}

export interface SaleInput {
  saleDate: string;
  status: SaleStatus;
  discountAmount: number;
  notes?: string;
  items: SaleItemInput[];
  clientRequestId?: string;
}

export interface BookingRecord {
  id: string | number;
  client_name: string | null;
  email: string | null;
  phone: string | null;
  service: string | null;
  budget: string | number | null;
  message: string | null;
  created_at: string;
}

export type AppPage = 'dashboard' | 'services' | 'add-sale' | 'sales-history' | 'reports' | 'bookings';
