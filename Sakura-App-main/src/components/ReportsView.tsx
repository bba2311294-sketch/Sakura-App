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
import { Database, Download } from 'lucide-react';
import type { AnalyticsResponse, Service } from '../types/domain';
import { api, ApiError, type FilterQueryParams } from '../lib/api';
import { formatPkr } from '../utils/format';
import { FilterBar } from './FilterBar';

interface ReportsViewProps {
  analytics: AnalyticsResponse | null;
  services: Service[];
  filters: FilterQueryParams;
  loading: boolean;
  error: string | null;
  onFiltersChange: (next: FilterQueryParams) => void;
  onResetFilters: () => void;
  onRetry: () => void;
}

function formatAxisPkr(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}

function formatDelta(pct: number | null): string {
  if (pct === null) return 'New';
  if (pct === 0) return '0%';
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

export function ReportsView({
  analytics,
  services,
  filters,
  loading,
  error,
  onFiltersChange,
  onResetFilters,
  onRetry,
}: ReportsViewProps) {
  const [exportingCsv, setExportingCsv] = useState(false);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleExportReport = async () => {
    setExportingCsv(true);
    setExportError(null);
    try {
      await api.exportReportCsv(filters);
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : 'Unable to export report.');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleBackup = async () => {
    setDownloadingBackup(true);
    setExportError(null);
    try {
      await api.downloadBackup();
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : 'Unable to download backup.');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const daily = analytics?.dailyRevenue ?? [];
  const monthly = analytics?.monthlyRevenue ?? [];
  const yearly = analytics?.yearlyRevenue ?? [];
  const byService = analytics?.servicePerformance ?? [];
  const comparison = analytics?.comparison;

  const hasAnyCompleted = (analytics?.summary?.totalSales ?? 0) > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-sakura-muted">
            Completed sales only · Timezone: Asia/Karachi
          </p>
          <h1 className="mt-1 font-display text-2xl font-medium tracking-tight text-sakura-ink sm:text-3xl">
            Reports & Analytics
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleBackup}
            disabled={downloadingBackup}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-sakura-border-strong bg-sakura-surface px-4 py-2 text-sm font-medium text-sakura-ink hover:bg-sakura-blush disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Database className="h-4 w-4" aria-hidden="true" />
            {downloadingBackup ? 'Preparing…' : 'Backup JSON'}
          </button>
          <button
            type="button"
            onClick={handleExportReport}
            disabled={exportingCsv}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-sakura-accent px-4 py-2 text-sm font-semibold text-white hover:bg-sakura-accent-hover disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exportingCsv ? 'Exporting…' : 'Export Report CSV'}
          </button>
        </div>
      </div>

      <FilterBar
        filters={filters}
        services={services}
        onChange={onFiltersChange}
        onReset={onResetFilters}
      />

      {(error || exportError) && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-sakura-cancelled/30 bg-[#FDF3F4] px-4 py-3 text-sm text-sakura-cancelled sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{exportError ?? error}</span>
          {error && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[36px] self-start rounded-lg border border-sakura-cancelled/40 px-3 py-1 text-xs font-medium hover:bg-white/60 sm:self-auto"
            >
              Try Again
            </button>
          )}
        </div>
      )}

      {/* Period Comparison */}
      {comparison && (
        <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5">
          <div className="mb-4">
            <h2 className="font-display text-lg font-medium text-sakura-ink">
              Sales Comparison Across Periods
            </h2>
            <p className="text-xs text-sakura-muted">
              {comparison.currentLabel} compared with {comparison.previousLabel}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 divide-y divide-sakura-border md:grid-cols-3 md:divide-x md:divide-y-0">
            <div className="pt-3 first:pt-0 md:px-5 md:pt-0 md:first:pl-0">
              <p className="text-xs text-sakura-muted">Revenue ({comparison.currentLabel})</p>
              <p className="mt-1.5 font-mono text-xl font-semibold text-sakura-ink tabular-nums">
                {formatPkr(comparison.currentRevenue)}
              </p>
              <p className="mt-1 text-xs text-sakura-muted tabular-nums">
                Prior: {formatPkr(comparison.previousRevenue)} ·{' '}
                <span className="font-medium text-sakura-ink">
                  {formatDelta(comparison.revenueChangePercent)}
                </span>
              </p>
            </div>

            <div className="pt-3 md:px-5 md:pt-0">
              <p className="text-xs text-sakura-muted">
                Completed Sales ({comparison.currentLabel})
              </p>
              <p className="mt-1.5 font-mono text-xl font-semibold text-sakura-ink tabular-nums">
                {comparison.currentSales}
              </p>
              <p className="mt-1 text-xs text-sakura-muted tabular-nums">
                Prior: {comparison.previousSales} ·{' '}
                <span className="font-medium text-sakura-ink">
                  {formatDelta(comparison.salesChangePercent)}
                </span>
              </p>
            </div>

            <div className="pt-3 md:px-5 md:pt-0">
              <p className="text-xs text-sakura-muted">
                Services Sold ({comparison.currentLabel})
              </p>
              <p className="mt-1.5 font-mono text-xl font-semibold text-sakura-ink tabular-nums">
                {comparison.currentQuantity}
              </p>
              <p className="mt-1 text-xs text-sakura-muted tabular-nums">
                Prior: {comparison.previousQuantity} ·{' '}
                <span className="font-medium text-sakura-ink">
                  {formatDelta(comparison.quantityChangePercent)}
                </span>
              </p>
            </div>
          </div>
        </section>
      )}

      {loading && !analytics ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-[300px] animate-pulse rounded-xl border border-sakura-border bg-sakura-surface p-5"
            />
          ))}
        </div>
      ) : !hasAnyCompleted ? (
        <section className="rounded-xl border border-dashed border-sakura-border-strong bg-sakura-surface px-6 py-16 text-center">
          <p className="font-display text-lg font-medium text-sakura-ink">
            No completed sales in this report range
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-sakura-muted">
            Daily, monthly, yearly, and service performance charts appear automatically once completed sales are recorded. Cancelled and pending sales are excluded from revenue reporting.
          </p>
        </section>
      ) : (
        <>
          {/* Daily & Monthly Revenue Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5">
              <h2 className="font-display text-lg font-medium text-sakura-ink">Daily Revenue</h2>
              <p className="text-xs text-sakura-muted">Completed sales per day (PKR)</p>
              <div className="mt-4 h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={daily} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ECE3E2" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#665D5F', fontSize: 11 }}
                      axisLine={{ stroke: '#ECE3E2' }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={formatAxisPkr}
                      tick={{ fill: '#665D5F', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={46}
                    />
                    <Tooltip
                      cursor={{ fill: '#F9ECF0' }}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #ECE3E2',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={(val) => [formatPkr(Number(val ?? 0)), 'Revenue']}
                    />
                    <Bar dataKey="revenue" fill="#B34563" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5">
              <h2 className="font-display text-lg font-medium text-sakura-ink">Monthly Revenue</h2>
              <p className="text-xs text-sakura-muted">Completed sales per month (PKR)</p>
              <div className="mt-4 h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ECE3E2" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#665D5F', fontSize: 11 }}
                      axisLine={{ stroke: '#ECE3E2' }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={formatAxisPkr}
                      tick={{ fill: '#665D5F', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={46}
                    />
                    <Tooltip
                      cursor={{ fill: '#F9ECF0' }}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #ECE3E2',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={(val) => [formatPkr(Number(val ?? 0)), 'Revenue']}
                    />
                    <Bar dataKey="revenue" fill="#7D3248" radius={[4, 4, 0, 0]} maxBarSize={42} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Yearly Revenue & Service-wise Revenue */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5">
              <h2 className="font-display text-lg font-medium text-sakura-ink">Yearly Revenue</h2>
              <p className="text-xs text-sakura-muted">Completed annual totals (PKR)</p>
              <div className="mt-4 h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={yearly} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ECE3E2" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#665D5F', fontSize: 12 }}
                      axisLine={{ stroke: '#ECE3E2' }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={formatAxisPkr}
                      tick={{ fill: '#665D5F', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={46}
                    />
                    <Tooltip
                      cursor={{ fill: '#F9ECF0' }}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #ECE3E2',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={(val) => [formatPkr(Number(val ?? 0)), 'Revenue']}
                    />
                    <Bar dataKey="revenue" fill="#3D3537" radius={[4, 4, 0, 0]} maxBarSize={56} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5">
              <h2 className="font-display text-lg font-medium text-sakura-ink">
                Service-wise Revenue
              </h2>
              <p className="text-xs text-sakura-muted">Net revenue per design service (PKR)</p>
              <div className="mt-4 h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={byService}
                    layout="vertical"
                    margin={{ top: 8, right: 16, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#ECE3E2" horizontal={false} />
                    <XAxis
                      type="number"
                      tickFormatter={formatAxisPkr}
                      tick={{ fill: '#665D5F', fontSize: 11 }}
                      axisLine={{ stroke: '#ECE3E2' }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="serviceName"
                      width={120}
                      tick={{ fill: '#1F1C1D', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#F9ECF0' }}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #ECE3E2',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={(val) => [formatPkr(Number(val ?? 0)), 'Revenue']}
                    />
                    <Bar dataKey="revenue" fill="#B34563" radius={[0, 4, 4, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Service-wise Quantity Sold Chart + Table */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5 xl:col-span-5">
              <h2 className="font-display text-lg font-medium text-sakura-ink">
                Quantity Sold by Service
              </h2>
              <p className="text-xs text-sakura-muted">Completed unit volume</p>
              <div className="mt-4 h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={byService}
                    layout="vertical"
                    margin={{ top: 8, right: 16, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#ECE3E2" horizontal={false} />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fill: '#665D5F', fontSize: 11 }}
                      axisLine={{ stroke: '#ECE3E2' }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="serviceName"
                      width={120}
                      tick={{ fill: '#1F1C1D', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#F9ECF0' }}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #ECE3E2',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={(val) => [Number(val ?? 0), 'Units Sold']}
                    />
                    <Bar dataKey="quantitySold" fill="#DF9BAE" radius={[0, 4, 4, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5 xl:col-span-7">
              <h2 className="font-display text-lg font-medium text-sakura-ink">
                Service Breakdown Table
              </h2>
              <p className="text-xs text-sakura-muted">
                Consistent with Sales History (discounts allocated proportionally)
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[460px] border-collapse text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-sakura-border text-[12px] font-medium text-sakura-muted">
                      <th className="py-2.5 pr-4 font-medium">Service</th>
                      <th className="py-2.5 pr-4 font-medium">Status</th>
                      <th className="py-2.5 pr-4 text-right font-medium">Sales</th>
                      <th className="py-2.5 pr-4 text-right font-medium">Qty Sold</th>
                      <th className="py-2.5 text-right font-medium">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sakura-border">
                    {byService.map((row) => (
                      <tr key={row.serviceId} className="hover:bg-sakura-blush/50">
                        <td className="py-3 pr-4 font-medium text-sakura-ink">{row.serviceName}</td>
                        <td
                          className={`py-3 pr-4 text-[12px] font-medium ${
                            row.isActive ? 'text-sakura-completed' : 'text-sakura-muted'
                          }`}
                        >
                          {row.isActive ? 'Active' : 'Inactive'}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono text-[12px] text-sakura-ink tabular-nums">
                          {row.salesCount}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono text-[12px] text-sakura-ink tabular-nums">
                          {row.quantitySold}
                        </td>
                        <td className="py-3 text-right font-mono font-medium text-sakura-ink tabular-nums whitespace-nowrap">
                          {formatPkr(row.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
