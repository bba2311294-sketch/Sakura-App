import type {
  AnalyticsResponse,
  DatePreset,
  PeriodComparison,
  RevenuePoint,
  Sale,
  SaleStatus,
  Service,
  ServicePerformance,
} from '../src/types/domain.ts';
import {
  APP_TIMEZONE,
  addDaysIso,
  formatShortDay,
  formatShortMonth,
  fromPaisa,
  getKarachiToday,
  getPresetDateRange,
  isValidIsoDate,
  toPaisa,
} from '../src/utils/format.ts';

export interface SaleFilters {
  preset?: DatePreset;
  from?: string;
  to?: string;
  serviceId?: string;
  status?: SaleStatus | 'all';
  search?: string;
}

export function calculateSaleTotals(
  items: Array<{ unitPrice: number; quantity: number }>,
  discountAmount: number,
): {
  lineTotals: number[];
  subtotalAmount: number;
  discountAmount: number;
  totalAmount: number;
} {
  let subtotalPaisa = 0;
  const lineTotals = items.map((item) => {
    const unitPaisa = toPaisa(item.unitPrice);
    const linePaisa = unitPaisa * item.quantity;
    subtotalPaisa += linePaisa;
    return fromPaisa(linePaisa);
  });

  const discountPaisa = toPaisa(discountAmount);
  if (discountPaisa < 0) {
    throw new Error('Discount cannot be negative.');
  }
  if (discountPaisa > subtotalPaisa) {
    throw new Error('Discount cannot exceed the sale subtotal.');
  }

  const totalPaisa = subtotalPaisa - discountPaisa;
  return {
    lineTotals,
    subtotalAmount: fromPaisa(subtotalPaisa),
    discountAmount: fromPaisa(discountPaisa),
    totalAmount: fromPaisa(totalPaisa),
  };
}

export function filterSales(sales: Sale[], filters: SaleFilters): Sale[] {
  const preset = filters.preset ?? 'all';
  const { from, to } = getPresetDateRange(preset, filters.from, filters.to);
  const serviceId = filters.serviceId && filters.serviceId !== 'all' ? filters.serviceId : null;
  const status = filters.status && filters.status !== 'all' ? filters.status : null;
  const q = (filters.search ?? '').trim().toLowerCase();

  return sales.filter((sale) => {
    if (from && sale.saleDate < from) return false;
    if (to && sale.saleDate > to) return false;
    if (status && sale.status !== status) return false;
    if (serviceId && !sale.items.some((item) => item.serviceId === serviceId)) return false;

    if (q) {
      const haystacks = [
        sale.saleNumber,
        sale.id,
        sale.saleDate,
        sale.status,
        sale.notes ?? '',
        ...sale.items.map((item) => item.serviceNameSnapshot),
      ];
      if (!haystacks.some((text) => text.toLowerCase().includes(q))) {
        return false;
      }
    }
    return true;
  });
}

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round((((current - previous) / previous) * 100) * 10) / 10;
}

function getComparisonRange(
  preset: DatePreset,
  from: string | null,
  to: string | null,
  today: string,
): {
  currentFrom: string;
  currentTo: string;
  previousFrom: string;
  previousTo: string;
  currentLabel: string;
  previousLabel: string;
} {
  if (preset === 'today') {
    const yesterday = addDaysIso(today, -1);
    return {
      currentFrom: today,
      currentTo: today,
      previousFrom: yesterday,
      previousTo: yesterday,
      currentLabel: 'Today',
      previousLabel: 'Yesterday',
    };
  }
  if (preset === 'week') {
    const range = getPresetDateRange('week', undefined, undefined, today);
    const currentFrom = range.from ?? today;
    const prevFrom = addDaysIso(currentFrom, -7);
    const prevTo = addDaysIso(today, -7);
    return {
      currentFrom,
      currentTo: today,
      previousFrom: prevFrom,
      previousTo: prevTo,
      currentLabel: 'This Week',
      previousLabel: 'Previous Week',
    };
  }
  if (preset === 'month') {
    const [y, m] = today.split('-').map(Number);
    const currentFrom = `${y}-${String(m).padStart(2, '0')}-01`;
    const prevMonthYear = m === 1 ? y - 1 : y;
    const prevMonth = m === 1 ? 12 : m - 1;
    const prevDaysInMonth = new Date(Date.UTC(prevMonthYear, prevMonth, 0)).getUTCDate();
    const currentDayNum = Number(today.split('-')[2]);
    const prevEndDay = Math.min(currentDayNum, prevDaysInMonth);
    return {
      currentFrom,
      currentTo: today,
      previousFrom: `${prevMonthYear}-${String(prevMonth).padStart(2, '0')}-01`,
      previousTo: `${prevMonthYear}-${String(prevMonth).padStart(2, '0')}-${String(prevEndDay).padStart(2, '0')}`,
      currentLabel: 'This Month',
      previousLabel: 'Last Month',
    };
  }
  if (preset === 'year') {
    const [y, m, d] = today.split('-').map(Number);
    const prevYear = y - 1;
    const prevDaysInMonth = new Date(Date.UTC(prevYear, m, 0)).getUTCDate();
    return {
      currentFrom: `${y}-01-01`,
      currentTo: today,
      previousFrom: `${prevYear}-01-01`,
      previousTo: `${prevYear}-${String(m).padStart(2, '0')}-${String(Math.min(d, prevDaysInMonth)).padStart(2, '0')}`,
      currentLabel: String(y),
      previousLabel: String(prevYear),
    };
  }
  if (preset === 'custom' && from && to && isValidIsoDate(from) && isValidIsoDate(to)) {
    const startMs = Date.parse(`${from}T00:00:00Z`);
    const endMs = Date.parse(`${to}T00:00:00Z`);
    const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
    return {
      currentFrom: from,
      currentTo: to,
      previousFrom: addDaysIso(from, -spanDays),
      previousTo: addDaysIso(from, -1),
      currentLabel: `${formatShortDay(from)} – ${formatShortDay(to)}`,
      previousLabel: 'Previous Period',
    };
  }

  // Default for "all": compare last 30 days vs prior 30 days
  const currentFrom = addDaysIso(today, -29);
  const previousFrom = addDaysIso(currentFrom, -30);
  const previousTo = addDaysIso(currentFrom, -1);
  return {
    currentFrom,
    currentTo: today,
    previousFrom,
    previousTo,
    currentLabel: 'Last 30 Days',
    previousLabel: 'Prior 30 Days',
  };
}

function summarizeCompletedForRange(
  sales: Sale[],
  from: string | null,
  to: string | null,
  serviceId: string | null,
): { revenuePaisa: number; salesCount: number; quantity: number } {
  let revenuePaisa = 0;
  let salesCount = 0;
  let quantity = 0;

  for (const sale of sales) {
    if (sale.status !== 'Completed') continue;
    if (from && sale.saleDate < from) continue;
    if (to && sale.saleDate > to) continue;

    if (serviceId) {
      const matchingItems = sale.items.filter((i) => i.serviceId === serviceId);
      if (matchingItems.length === 0) continue;
      salesCount += 1;
      for (const item of matchingItems) {
        quantity += item.quantity;
        // Allocate line revenue proportional to discount ratio on the sale
        const saleSubPaisa = toPaisa(sale.subtotalAmount);
        const saleDiscPaisa = toPaisa(sale.discountAmount);
        const linePaisa = toPaisa(item.lineTotal);
        if (saleSubPaisa > 0 && saleDiscPaisa > 0) {
          const shareDisc = Math.round((linePaisa / saleSubPaisa) * saleDiscPaisa);
          revenuePaisa += Math.max(0, linePaisa - shareDisc);
        } else {
          revenuePaisa += linePaisa;
        }
      }
    } else {
      salesCount += 1;
      revenuePaisa += toPaisa(sale.totalAmount);
      for (const item of sale.items) {
        quantity += item.quantity;
      }
    }
  }
  return { revenuePaisa, salesCount, quantity };
}

export function buildAnalytics(
  sales: Sale[],
  services: Service[],
  filters: SaleFilters,
): AnalyticsResponse {
  const today = getKarachiToday();
  const preset: DatePreset = filters.preset ?? 'all';
  const { from, to } = getPresetDateRange(preset, filters.from, filters.to, today);
  const serviceId = filters.serviceId && filters.serviceId !== 'all' ? filters.serviceId : null;

  // All sales in date + service scope (regardless of status, for pending/cancelled counters)
  const dateAndServiceSales = sales.filter((sale) => {
    if (from && sale.saleDate < from) return false;
    if (to && sale.saleDate > to) return false;
    if (serviceId && !sale.items.some((i) => i.serviceId === serviceId)) return false;
    return true;
  });

  // Strict business rule: only Completed sales count towards revenue & performance metrics
  const completedStats = summarizeCompletedForRange(sales, from, to, serviceId);
  let pendingSales = 0;
  let cancelledSales = 0;
  let pendingAmountPaisa = 0;

  for (const sale of dateAndServiceSales) {
    if (sale.status === 'Pending') {
      pendingSales += 1;
      if (serviceId) {
        const sub = toPaisa(sale.subtotalAmount);
        const disc = toPaisa(sale.discountAmount);
        for (const item of sale.items) {
          if (item.serviceId !== serviceId) continue;
          const line = toPaisa(item.lineTotal);
          const shareDisc = sub > 0 && disc > 0 ? Math.round((line / sub) * disc) : 0;
          pendingAmountPaisa += Math.max(0, line - shareDisc);
        }
      } else {
        pendingAmountPaisa += toPaisa(sale.totalAmount);
      }
    } else if (sale.status === 'Cancelled') {
      cancelledSales += 1;
    }
  }

  const activeServicesCount = services.filter((s) => s.isActive).length;
  const totalRevenue = fromPaisa(completedStats.revenuePaisa);
  const averageSaleValue =
    completedStats.salesCount > 0
      ? fromPaisa(Math.round(completedStats.revenuePaisa / completedStats.salesCount))
      : 0;

  // Time-series aggregations (Completed sales only)
  const dailyMap = new Map<string, { revenuePaisa: number; salesCount: number; quantity: number }>();
  const monthlyMap = new Map<string, { revenuePaisa: number; salesCount: number; quantity: number }>();
  const yearlyMap = new Map<string, { revenuePaisa: number; salesCount: number; quantity: number }>();
  const serviceMap = new Map<
    string,
    { serviceName: string; revenuePaisa: number; quantitySold: number; saleIds: Set<string> }
  >();

  const serviceActiveLookup = new Map<string, boolean>();
  for (const svc of services) {
    serviceActiveLookup.set(svc.id, svc.isActive);
  }

  for (const sale of dateAndServiceSales) {
    if (sale.status !== 'Completed') continue;

    const saleSubPaisa = toPaisa(sale.subtotalAmount);
    const saleDiscPaisa = toPaisa(sale.discountAmount);

    let includedRevenuePaisa = 0;
    let includedQuantity = 0;
    let remainingDiscPaisa = saleDiscPaisa;
    const itemsToProcess = sale.items;

    const itemAdjustedRevenue = itemsToProcess.map((item, idx) => {
      const linePaisa = toPaisa(item.lineTotal);
      let netLinePaisa = linePaisa;
      if (saleSubPaisa > 0 && saleDiscPaisa > 0) {
        const discShare =
          idx === itemsToProcess.length - 1
            ? remainingDiscPaisa
            : Math.round((linePaisa / saleSubPaisa) * saleDiscPaisa);
        remainingDiscPaisa -= discShare;
        netLinePaisa = Math.max(0, linePaisa - discShare);
      }
      return netLinePaisa;
    });

    sale.items.forEach((item, idx) => {
      if (serviceId && item.serviceId !== serviceId) return;
      const netLinePaisa = itemAdjustedRevenue[idx];
      includedRevenuePaisa += netLinePaisa;
      includedQuantity += item.quantity;

      const existing = serviceMap.get(item.serviceId);
      if (existing) {
        existing.revenuePaisa += netLinePaisa;
        existing.quantitySold += item.quantity;
        existing.saleIds.add(sale.id);
      } else {
        serviceMap.set(item.serviceId, {
          serviceName: item.serviceNameSnapshot,
          revenuePaisa: netLinePaisa,
          quantitySold: item.quantity,
          saleIds: new Set([sale.id]),
        });
      }
    });

    const dayKey = sale.saleDate;
    const monthKey = sale.saleDate.slice(0, 7);
    const yearKey = sale.saleDate.slice(0, 4);

    const pushBucket = (
      map: Map<string, { revenuePaisa: number; salesCount: number; quantity: number }>,
      key: string,
    ) => {
      const bucket = map.get(key);
      if (bucket) {
        bucket.revenuePaisa += includedRevenuePaisa;
        bucket.salesCount += 1;
        bucket.quantity += includedQuantity;
      } else {
        map.set(key, {
          revenuePaisa: includedRevenuePaisa,
          salesCount: 1,
          quantity: includedQuantity,
        });
      }
    };

    pushBucket(dailyMap, dayKey);
    pushBucket(monthlyMap, monthKey);
    pushBucket(yearlyMap, yearKey);
  }

  const dailyRevenue: RevenuePoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => ({
      key,
      label: formatShortDay(key),
      revenue: fromPaisa(v.revenuePaisa),
      salesCount: v.salesCount,
      quantity: v.quantity,
    }));

  const monthlyRevenue: RevenuePoint[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => ({
      key,
      label: formatShortMonth(key),
      revenue: fromPaisa(v.revenuePaisa),
      salesCount: v.salesCount,
      quantity: v.quantity,
    }));

  const yearlyRevenue: RevenuePoint[] = Array.from(yearlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => ({
      key,
      label: key,
      revenue: fromPaisa(v.revenuePaisa),
      salesCount: v.salesCount,
      quantity: v.quantity,
    }));

  const servicePerformance: ServicePerformance[] = Array.from(serviceMap.entries())
    .map(([id, v]) => ({
      serviceId: id,
      serviceName: v.serviceName,
      revenue: fromPaisa(v.revenuePaisa),
      quantitySold: v.quantitySold,
      salesCount: v.saleIds.size,
      isActive: serviceActiveLookup.get(id) ?? false,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const compRange = getComparisonRange(preset, from, to, today);
  const currentComp = summarizeCompletedForRange(
    sales,
    compRange.currentFrom,
    compRange.currentTo,
    serviceId,
  );
  const previousComp = summarizeCompletedForRange(
    sales,
    compRange.previousFrom,
    compRange.previousTo,
    serviceId,
  );

  const comparison: PeriodComparison = {
    currentLabel: compRange.currentLabel,
    previousLabel: compRange.previousLabel,
    currentRevenue: fromPaisa(currentComp.revenuePaisa),
    previousRevenue: fromPaisa(previousComp.revenuePaisa),
    currentSales: currentComp.salesCount,
    previousSales: previousComp.salesCount,
    currentQuantity: currentComp.quantity,
    previousQuantity: previousComp.quantity,
    revenueChangePercent: pctChange(currentComp.revenuePaisa, previousComp.revenuePaisa),
    salesChangePercent: pctChange(currentComp.salesCount, previousComp.salesCount),
    quantityChangePercent: pctChange(currentComp.quantity, previousComp.quantity),
  };

  return {
    timezone: APP_TIMEZONE,
    range: { preset, from, to },
    summary: {
      totalRevenue,
      totalSales: completedStats.salesCount,
      servicesSold: completedStats.quantity,
      activeServices: activeServicesCount,
      pendingSales,
      cancelledSales,
      pendingAmount: fromPaisa(pendingAmountPaisa),
      averageSaleValue,
    },
    dailyRevenue,
    monthlyRevenue,
    yearlyRevenue,
    servicePerformance,
    comparison,
  };
}

/**
 * Neutralize CSV formula injection (Excel/Sheets) and quote safely.
 */
export function csvEscape(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  const trimmedLeading = str.replace(/^[\t\r ]+/, '');
  const neutralized = /^[=+\-@\t\r]/.test(trimmedLeading) || /^[=+\-@\t\r]/.test(str)
    ? `'${str}`
    : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildSalesCsv(sales: Sale[]): string {
  const headers = [
    'Sale ID',
    'Sale Date (Asia/Karachi)',
    'Service Name',
    'Quantity',
    'Unit Selling Price (PKR)',
    'Line Total (PKR)',
    'Sale Discount (PKR)',
    'Transaction Total (PKR)',
    'Sale Status',
    'Notes',
  ];

  const rows: string[] = [headers.map(csvEscape).join(',')];

  const sorted = [...sales].sort(
    (a, b) => b.saleDate.localeCompare(a.saleDate) || b.createdAt.localeCompare(a.createdAt),
  );

  for (const sale of sorted) {
    if (sale.items.length === 0) {
      rows.push(
        [
          sale.saleNumber,
          sale.saleDate,
          '',
          0,
          '0.00',
          '0.00',
          sale.discountAmount.toFixed(2),
          sale.totalAmount.toFixed(2),
          sale.status,
          sale.notes ?? '',
        ]
          .map(csvEscape)
          .join(','),
      );
      continue;
    }

    for (const item of sale.items) {
      rows.push(
        [
          sale.saleNumber,
          sale.saleDate,
          item.serviceNameSnapshot,
          item.quantity,
          item.unitPrice.toFixed(2),
          item.lineTotal.toFixed(2),
          sale.discountAmount.toFixed(2),
          sale.totalAmount.toFixed(2),
          sale.status,
          sale.notes ?? '',
        ]
          .map(csvEscape)
          .join(','),
      );
    }
  }

  return rows.join('\r\n');
}

export function buildReportCsv(analytics: AnalyticsResponse): string {
  const lines: string[] = [];
  lines.push(['Sakura Design Agency — Financial Summary Report'].map(csvEscape).join(','));
  lines.push(['Timezone', analytics.timezone].map(csvEscape).join(','));
  lines.push(
    [
      'Date Range',
      analytics.range.from && analytics.range.to
        ? `${analytics.range.from} to ${analytics.range.to}`
        : 'All Time',
    ]
      .map(csvEscape)
      .join(','),
  );
  lines.push('');
  lines.push(['Metric', 'Value'].map(csvEscape).join(','));
  lines.push(['Total Revenue (Completed Only, PKR)', analytics.summary.totalRevenue.toFixed(2)].map(csvEscape).join(','));
  lines.push(['Completed Sales', analytics.summary.totalSales].map(csvEscape).join(','));
  lines.push(['Services Sold (Quantity)', analytics.summary.servicesSold].map(csvEscape).join(','));
  lines.push(['Active Services', analytics.summary.activeServices].map(csvEscape).join(','));
  lines.push(['Pending Sales', analytics.summary.pendingSales].map(csvEscape).join(','));
  lines.push(['Cancelled Sales', analytics.summary.cancelledSales].map(csvEscape).join(','));
  lines.push('');
  lines.push(['Service Name', 'Status', 'Quantity Sold', 'Transactions', 'Revenue (PKR)'].map(csvEscape).join(','));
  for (const row of analytics.servicePerformance) {
    lines.push(
      [
        row.serviceName,
        row.isActive ? 'Active' : 'Inactive',
        row.quantitySold,
        row.salesCount,
        row.revenue.toFixed(2),
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  lines.push('');
  lines.push(['Monthly Period', 'Completed Sales', 'Quantity Sold', 'Revenue (PKR)'].map(csvEscape).join(','));
  for (const row of analytics.monthlyRevenue) {
    lines.push(
      [row.key, row.salesCount, row.quantity, row.revenue.toFixed(2)].map(csvEscape).join(','),
    );
  }
  return lines.join('\r\n');
}
