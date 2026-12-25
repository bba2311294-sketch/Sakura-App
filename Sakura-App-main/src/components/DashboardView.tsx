import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Plus } from 'lucide-react';
import type { AnalyticsResponse, AppPage, Sale, Service } from '../types/domain';
import type { FilterQueryParams } from '../lib/api';
import { formatDisplayDate, formatPkr } from '../utils/format';
import { FilterBar } from './FilterBar';

interface DashboardViewProps {
  analytics: AnalyticsResponse | null;
  recentSales: Sale[];
  services: Service[];
  filters: FilterQueryParams;
  loading: boolean;
  error: string | null;
  onFiltersChange: (next: FilterQueryParams) => void;
  onResetFilters: () => void;
  onNavigate: (page: AppPage) => void;
  onEditSale: (sale: Sale) => void;
  onRetry: () => void;
}

type ChartPeriod = 'daily' | 'monthly' | 'yearly';

function formatAxisPkr(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}

export function DashboardView({
  analytics,
  recentSales,
  services,
  filters,
  loading,
  error,
  onFiltersChange,
  onResetFilters,
  onNavigate,
  onEditSale,
  onRetry,
}: DashboardViewProps) {
  const [chartPeriod, setChartPeriod] = useState<ChartPeriod>('monthly');

  const summary = analytics?.summary;
  const chartData =
    chartPeriod === 'daily'
      ? (analytics?.dailyRevenue ?? [])
      : chartPeriod === 'yearly'
        ? (analytics?.yearlyRevenue ?? [])
        : (analytics?.monthlyRevenue ?? []);

  const topServices = (analytics?.servicePerformance ?? []).slice(0, 5);

  const statusTextClass = (status: Sale['status']) => {
    if (status === 'Completed') return 'text-sakura-completed';
    if (status === 'Pending') return 'text-sakura-pending';
    return 'text-sakura-cancelled';
  };

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-sakura-muted">
            Sakura Design Agency · Karachi, Pakistan
          </p>
          <h1 className="mt-1 font-display text-2xl font-medium tracking-tight text-sakura-ink sm:text-3xl">
            Business Overview
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('add-sale')}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-sakura-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sakura-accent-hover whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add New Sale
        </button>
      </div>

      <FilterBar
        filters={filters}
        services={services}
        onChange={onFiltersChange}
        onReset={onResetFilters}
      />

      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-sakura-cancelled/30 bg-[#FDF3F4] px-4 py-3 text-sm text-sakura-cancelled sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[36px] self-start rounded-lg border border-sakura-cancelled/40 px-3 py-1 text-xs font-medium hover:bg-white/60 sm:self-auto"
          >
            Try Again
          </button>
        </div>
      )}

      {/* 4 Summary Cards */}
      <section aria-label="Dashboard summary figures" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading && !summary ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-[116px] animate-pulse rounded-xl border border-sakura-border bg-sakura-surface p-5"
            >
              <div className="h-3 w-24 rounded bg-sakura-blush" />
              <div className="mt-4 h-7 w-36 rounded bg-sakura-blush" />
              <div className="mt-3 h-3 w-28 rounded bg-sakura-blush" />
            </div>
          ))
        ) : (
          <>
            <div className="rounded-xl border border-sakura-border bg-sakura-surface p-5">
              <p className="text-xs font-medium text-sakura-muted">Total Revenue</p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-sakura-ink tabular-nums">
                {formatPkr(summary?.totalRevenue ?? 0)}
              </p>
              <p className="mt-2 text-xs text-sakura-muted">
                Completed sales only
                {summary && summary.pendingSales > 0
                  ? ` · ${formatPkr(summary.pendingAmount)} pending`
                  : ''}
              </p>
            </div>

            <div className="rounded-xl border border-sakura-border bg-sakura-surface p-5">
              <p className="text-xs font-medium text-sakura-muted">Total Sales</p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-sakura-ink tabular-nums">
                {summary?.totalSales ?? 0}
              </p>
              <p className="mt-2 text-xs text-sakura-muted tabular-nums">
                Completed transactions
                {summary && (summary.pendingSales > 0 || summary.cancelledSales > 0)
                  ? ` · ${summary.pendingSales} pending · ${summary.cancelledSales} cancelled`
                  : ''}
              </p>
            </div>

            <div className="rounded-xl border border-sakura-border bg-sakura-surface p-5">
              <p className="text-xs font-medium text-sakura-muted">Services Sold</p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-sakura-ink tabular-nums">
                {summary?.servicesSold ?? 0}
              </p>
              <p className="mt-2 text-xs text-sakura-muted tabular-nums">
                {summary && summary.totalSales > 0
                  ? `Avg sale ${formatPkr(summary.averageSaleValue)}`
                  : 'Total completed unit quantity'}
              </p>
            </div>

            <div className="rounded-xl border border-sakura-border bg-sakura-surface p-5">
              <p className="text-xs font-medium text-sakura-muted">Active Services</p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-sakura-ink tabular-nums">
                {summary?.activeServices ?? services.filter((s) => s.isActive).length}
              </p>
              <p className="mt-2 text-xs text-sakura-muted tabular-nums">
                {services.length} total in catalogue
              </p>
            </div>
          </>
        )}
      </section>

      {/* Revenue Chart + Service Breakdown */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5 xl:col-span-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-medium text-sakura-ink">Revenue Trend</h2>
              <p className="text-xs text-sakura-muted">Completed transactions in PKR</p>
            </div>
            <div
              className="flex items-center gap-1 self-start rounded-lg bg-sakura-blush p-1 sm:self-auto"
              role="group"
              aria-label="Chart period"
            >
              {(['daily', 'monthly', 'yearly'] as ChartPeriod[]).map((period) => (
                <button
                  key={period}
                  type="button"
                  onClick={() => setChartPeriod(period)}
                  className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                    chartPeriod === period
                      ? 'bg-sakura-surface text-sakura-ink shadow-sm'
                      : 'text-sakura-muted hover:text-sakura-ink'
                  }`}
                >
                  {period}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 h-[280px] w-full">
            {chartData.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-sakura-border-strong bg-sakura-canvas px-4 text-center">
                <p className="text-sm font-medium text-sakura-ink">No completed sales to chart yet</p>
                <p className="mt-1 max-w-sm text-xs text-sakura-muted">
                  {services.length === 0
                    ? 'Start by adding your design services, then record your first completed sale.'
                    : 'Record a completed sale or adjust your filters to see revenue trends.'}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate(services.length === 0 ? 'services' : 'add-sale')}
                  className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-sakura-accent px-4 py-2 text-xs font-semibold text-white hover:bg-sakura-accent-hover"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {services.length === 0 ? 'Add First Service' : 'Record First Sale'}
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ECE3E2" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#665D5F', fontSize: 12 }}
                    axisLine={{ stroke: '#ECE3E2' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatAxisPkr}
                    tick={{ fill: '#665D5F', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip
                    cursor={{ fill: '#F9ECF0' }}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #ECE3E2',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#1F1C1D',
                    }}
                    formatter={(value) => [formatPkr(Number(value ?? 0)), 'Revenue']}
                  />
                  <Bar dataKey="revenue" fill="#B34563" radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* Top Services Revenue */}
        <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5 xl:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-medium text-sakura-ink">
                Service Performance
              </h2>
              <p className="text-xs text-sakura-muted">Completed revenue share</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sakura-accent hover:underline whitespace-nowrap shrink-0"
            >
              Reports
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {topServices.length === 0 ? (
            <div className="mt-6 rounded-lg border border-dashed border-sakura-border-strong bg-sakura-canvas px-4 py-10 text-center">
              <p className="text-sm font-medium text-sakura-ink">No service sales recorded</p>
              <p className="mt-1 text-xs text-sakura-muted">
                Revenue by design service appears once sales are marked Completed.
              </p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-sakura-border">
              {topServices.map((item) => {
                const total = summary?.totalRevenue ?? 0;
                const share = total > 0 ? Math.min(100, Math.round((item.revenue / total) * 100)) : 0;
                return (
                  <li key={item.serviceId} className="py-3.5 first:pt-2 last:pb-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-sm font-medium text-sakura-ink">
                        {item.serviceName}
                      </span>
                      <span className="font-mono text-sm font-medium text-sakura-ink tabular-nums whitespace-nowrap shrink-0">
                        {formatPkr(item.revenue)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-sakura-muted tabular-nums">
                      <span>
                        {item.quantitySold} {item.quantitySold === 1 ? 'unit' : 'units'} ·{' '}
                        {item.salesCount} {item.salesCount === 1 ? 'sale' : 'sales'}
                      </span>
                      <span>{share}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-sakura-blush">
                      <div
                        className="h-full rounded-full bg-sakura-accent"
                        style={{ width: `${share}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Recent Sales */}
      <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-medium text-sakura-ink">Recent Sales</h2>
            <p className="text-xs text-sakura-muted">Latest transactions in selected period</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sales-history')}
            className="inline-flex items-center gap-1 text-xs font-medium text-sakura-accent hover:underline whitespace-nowrap shrink-0"
          >
            View All History
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {recentSales.length === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed border-sakura-border-strong bg-sakura-canvas px-4 py-10 text-center">
            <p className="text-sm font-medium text-sakura-ink">No sales recorded yet</p>
            <p className="mt-1 text-xs text-sakura-muted">
              Every sale you record will immediately update your dashboard figures and charts.
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-[16px]">
              <thead>
                <tr className="border-b border-sakura-border text-[16px] font-medium text-sakura-muted">
                  <th className="py-2.5 pr-4 font-medium">Sale ID</th>
                  <th className="py-2.5 pr-4 font-medium">Date</th>
                  <th className="py-2.5 pr-4 font-medium">Services</th>
                  <th className="py-2.5 pr-4 text-right font-medium">Qty</th>
                  <th className="py-2.5 pr-4 text-right font-medium">Total</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sakura-border">
                {recentSales.slice(0, 6).map((sale) => {
                  const totalQty = sale.items.reduce((acc, i) => acc + i.quantity, 0);
                  const serviceLabel =
                    sale.items.length === 1
                      ? sale.items[0].serviceNameSnapshot
                      : `${sale.items[0]?.serviceNameSnapshot ?? '—'} +${sale.items.length - 1} more`;
                  return (
                    <tr key={sale.id} className="transition-colors hover:bg-sakura-blush/50">
                      <td className="py-3 pr-4 font-mono text-[16px] text-sakura-ink tabular-nums whitespace-nowrap">
                        {sale.saleNumber}
                      </td>
                      <td className="py-3 pr-4 text-[16px] text-sakura-muted tabular-nums whitespace-nowrap">
                        {formatDisplayDate(sale.saleDate)}
                      </td>
                      <td className="py-3 pr-4 text-sakura-ink max-w-[240px] truncate">
                        {serviceLabel}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-[16px] text-sakura-ink tabular-nums">
                        {totalQty}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-medium text-sakura-ink tabular-nums whitespace-nowrap">
                        {formatPkr(sale.totalAmount)}
                      </td>
                      <td className={`py-3 pr-4 text-[16px] font-medium whitespace-nowrap ${statusTextClass(sale.status)}`}>
                        {sale.status}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onEditSale(sale)}
                          className="text-[16px] font-medium text-sakura-accent hover:underline"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
