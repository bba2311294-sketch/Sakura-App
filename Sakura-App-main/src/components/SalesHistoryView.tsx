import { useState } from 'react';
import { Download, Edit2, Plus, Trash2, XCircle } from 'lucide-react';
import type { Sale, Service } from '../types/domain';
import { api, ApiError, type FilterQueryParams } from '../lib/api';
import { formatPkr } from '../utils/format';
import { ConfirmModal } from './ConfirmModal';
import { FilterBar } from './FilterBar';

interface SalesHistoryViewProps {
  sales: Sale[];
  services: Service[];
  filters: FilterQueryParams;
  loading: boolean;
  error: string | null;
  onFiltersChange: (next: FilterQueryParams) => void;
  onResetFilters: () => void;
  onAddSale: () => void;
  onEditSale: (sale: Sale) => void;
  onChanged: (message: string) => Promise<void>;
  onRetry: () => void;
}

// Helper to handle snake_case or camelCase fields returned by Supabase/API
function getSaleDisplay(sale: Sale) {
  const s = sale as Sale & Record<string, any>;

  const saleId = s.saleNumber || s.id.slice(0, 8);
  const rawDate = s.saleDate ?? s.sale_date ?? '';
  const saleDate = rawDate ? String(rawDate).slice(0, 10) : '—';

  const quoteNumber = s.quoteNumber ?? s.quote_number ?? '—';

  const rawServiceName =
    s.serviceName ??
    s.service_name ??
    (s.items?.length ? s.items.map((i: any) => i.serviceNameSnapshot).join(', ') : '') ??
    '';
  const serviceName = rawServiceName.replace(/^Quote\s+SQ-\d+\s*\|\s*/i, '').trim() || '—';

  const qty = Number(
    s.quantity ??
      (s.items?.length ? s.items.reduce((acc: number, i: any) => acc + Number(i.quantity || 0), 0) : 1)
  );

  const unitPrice = Number(
    s.unitPrice ??
      s.unit_price ??
      (s.items?.length ? s.items[0].unitPrice : 0)
  );

  const addonName = s.addonName ?? s.addon_name ?? '';
  const addonPrice = Number(s.addonPrice ?? s.addon_price ?? 0);

  const discount = Number(s.discountAmount ?? s.discount ?? 0);
  const tax = Number(s.tax ?? 0);

  const hasNewPricing =
    s.unit_price !== undefined ||
    s.unitPrice !== undefined ||
    s.addon_price !== undefined ||
    s.addonPrice !== undefined ||
    s.tax !== undefined;

  const totalAmount = hasNewPricing
    ? unitPrice * qty + addonPrice - discount + tax
    : Number(s.totalAmount ?? s.total_amount ?? 0);

  return {
    saleId,
    quoteNumber,
    saleDate,
    serviceName,
    qty,
    unitPrice,
    addonName,
    addonPrice,
    discount,
    tax,
    totalAmount,
  };
}

export function SalesHistoryView({
  sales,
  services,
  filters,
  loading,
  error,
  onFiltersChange,
  onResetFilters,
  onAddSale,
  onEditSale,
  onChanged,
  onRetry,
}: SalesHistoryViewProps) {
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Sale | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Sale | null>(null);
  const [busy, setBusy] = useState(false);

  const statusTextClass = (status: Sale['status']) => {
    if (status === 'Completed') return 'text-sakura-completed';
    if (status === 'Pending') return 'text-sakura-pending';
    return 'text-sakura-cancelled';
  };

  const handleExportCsv = async () => {
    setExporting(true);
    setActionError(null);
    try {
      await api.exportSalesCsv(filters);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to export CSV.');
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.deleteSale(deleteTarget.id);
      const label = deleteTarget.saleNumber || deleteTarget.id.slice(0, 8);
      setDeleteTarget(null);
      await onChanged(`Deleted sale ${label}. All totals and charts updated.`);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to delete sale.');
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.updateSale(cancelTarget.id, {
        saleDate: cancelTarget.saleDate,
        status: 'Cancelled',
        discountAmount: cancelTarget.discountAmount,
        notes: cancelTarget.notes,
        items: cancelTarget.items.map((item) => ({
          serviceId: item.serviceId,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
        })),
      });
      const label = cancelTarget.saleNumber || cancelTarget.id.slice(0, 8);
      setCancelTarget(null);
      await onChanged(`Marked sale ${label} as Cancelled. Excluded from revenue calculations.`);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to cancel sale.');
      setCancelTarget(null);
    } finally {
      setBusy(false);
    }
  };

  // Summary strip for currently visible completed sales
  const completedInView = sales.filter((s) => s.status === 'Completed');
  const completedRevenue = completedInView.reduce(
    (acc, s) => acc + getSaleDisplay(s).totalAmount,
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-base font-medium text-sakura-muted tabular-nums">
            {sales.length} {sales.length === 1 ? 'record' : 'records'} shown ·{' '}
            <span className="text-base font-semibold text-sakura-ink">
              {formatPkr(completedRevenue)} completed revenue
            </span>
          </p>
          <h1 className="mt-1 font-display text-2xl font-medium tracking-tight text-sakura-ink sm:text-3xl">
            Sales History
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting || sales.length === 0}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-sakura-border-strong bg-sakura-surface px-4 py-2 text-sm font-medium text-sakura-ink transition-colors hover:bg-sakura-blush disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={onAddSale}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-sakura-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sakura-accent-hover whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add New Sale
          </button>
        </div>
      </div>

      <FilterBar
        filters={filters}
        services={services}
        showSearch
        showStatus
        onChange={onFiltersChange}
        onReset={onResetFilters}
      />

      {(error || actionError) && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-sakura-cancelled/30 bg-[#FDF3F4] px-4 py-3 text-sm text-sakura-cancelled sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{actionError ?? error}</span>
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

      <section className="rounded-xl border border-sakura-border bg-sakura-surface">
        {loading && sales.length === 0 ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded bg-sakura-blush" />
            ))}
          </div>
        ) : sales.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-lg font-medium text-sakura-ink">
              No sales records found
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-sakura-muted">
              Record a sale to start tracking transactions, or reset your active filters to view all history.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onResetFilters}
                className="min-h-[42px] rounded-lg border border-sakura-border-strong px-4 py-2 text-sm font-medium text-sakura-ink hover:bg-sakura-blush"
              >
                Reset Filters
              </button>
              <button
                type="button"
                onClick={onAddSale}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-sakura-accent px-4 py-2 text-sm font-semibold text-white hover:bg-sakura-accent-hover"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add New Sale
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[1100px] border-collapse text-left text-[15px]">
                <thead>
                  <tr className="border-b border-sakura-border text-[15px] font-medium text-sakura-muted">
                    <th className="px-4 py-3.5 font-medium whitespace-nowrap">Sale ID</th>
                    <th className="px-4 py-3.5 font-medium whitespace-nowrap">Quote #</th>
                    <th className="px-4 py-3.5 font-medium whitespace-nowrap">Sale Date</th>
                    <th className="px-4 py-3.5 font-medium">Service Name</th>
                    <th className="px-4 py-3.5 text-right font-medium whitespace-nowrap">Qty</th>
                    <th className="px-4 py-3.5 text-right font-medium whitespace-nowrap">Unit Price</th>
                    <th className="px-4 py-3.5 font-medium whitespace-nowrap">Add-on</th>
                    <th className="px-4 py-3.5 text-right font-medium whitespace-nowrap">Discount</th>
                    <th className="px-4 py-3.5 text-right font-medium whitespace-nowrap">Tax</th>
                    <th className="px-4 py-3.5 text-right font-medium whitespace-nowrap">Total</th>
                    <th className="px-4 py-3.5 font-medium whitespace-nowrap">Status</th>
                    <th className="px-4 py-3.5 text-right font-medium whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sakura-border">
                  {sales.map((sale) => {
                    const row = getSaleDisplay(sale);
                    return (
                      <tr key={sale.id} className="align-top transition-colors hover:bg-sakura-blush/50">
                        <td className="px-4 py-3.5 font-mono text-sakura-ink tabular-nums whitespace-nowrap">
                          {row.saleId}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-sakura-ink tabular-nums whitespace-nowrap">
                          {row.quoteNumber}
                        </td>
                        <td className="px-4 py-3.5 text-sakura-muted tabular-nums whitespace-nowrap">
                          {row.saleDate}
                        </td>
                        <td className="px-4 py-3.5 text-sakura-ink">
                          <div className="leading-snug">{row.serviceName}</div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-sakura-ink tabular-nums whitespace-nowrap">
                          {row.qty}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-sakura-muted tabular-nums whitespace-nowrap">
                          {formatPkr(row.unitPrice)}
                        </td>
                        <td className="px-4 py-3.5 text-sakura-ink whitespace-nowrap">
                          {row.addonName || row.addonPrice > 0 ? (
                            <div className="leading-snug">
                              <div>{row.addonName || 'Add-on'}</div>
                              {row.addonPrice > 0 && (
                                <div className="font-mono text-sm text-sakura-muted tabular-nums">
                                  {formatPkr(row.addonPrice)}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-sakura-muted">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-sakura-muted tabular-nums whitespace-nowrap">
                          {row.discount > 0 ? formatPkr(row.discount) : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-sakura-muted tabular-nums whitespace-nowrap">
                          {row.tax > 0 ? formatPkr(row.tax) : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-semibold text-sakura-ink tabular-nums whitespace-nowrap">
                          {formatPkr(row.totalAmount)}
                        </td>
                        <td className={`px-4 py-3.5 font-medium whitespace-nowrap ${statusTextClass(sale.status)}`}>
                          {sale.status}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => onEditSale(sale)}
                              className="inline-flex items-center gap-1 font-medium text-sakura-accent hover:underline"
                            >
                              <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </button>
                            {sale.status !== 'Cancelled' && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(sale)}
                                className="inline-flex items-center gap-1 font-medium text-sakura-pending hover:underline"
                                aria-label={`Cancel sale ${row.saleId}`}
                              >
                                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(sale)}
                              className="inline-flex items-center gap-1 font-medium text-sakura-cancelled hover:underline"
                              aria-label={`Delete sale ${row.saleId}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile / Tablet Stacked Ledger */}
            <ul className="divide-y divide-sakura-border lg:hidden">
              {sales.map((sale) => {
                const row = getSaleDisplay(sale);
                return (
                  <li key={sale.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-[15px] font-medium text-sakura-ink tabular-nums">
                          {row.saleId}
                          {row.quoteNumber !== '—' && (
                            <span className="ml-2 text-sakura-muted">({row.quoteNumber})</span>
                          )}
                        </p>
                        <p className="mt-0.5 text-[15px] text-sakura-muted tabular-nums">
                          {row.saleDate}
                          <span aria-hidden="true"> · </span>
                          <span className={`font-medium ${statusTextClass(sale.status)}`}>
                            {sale.status}
                          </span>
                        </p>
                      </div>
                      <p className="font-mono text-base font-semibold text-sakura-ink tabular-nums whitespace-nowrap">
                        {formatPkr(row.totalAmount)}
                      </p>
                    </div>

                    <div className="mt-3 space-y-1 text-[15px] text-sakura-ink">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate">
                          {row.serviceName} × {row.qty}
                        </span>
                        <span className="font-mono text-sakura-muted tabular-nums whitespace-nowrap">
                          {formatPkr(row.unitPrice)}
                        </span>
                      </div>
                      {(row.addonName || row.addonPrice > 0) && (
                        <div className="flex items-baseline justify-between gap-3 text-sakura-muted">
                          <span className="truncate">Add-on: {row.addonName || 'Add-on'}</span>
                          <span className="font-mono tabular-nums whitespace-nowrap">
                            {formatPkr(row.addonPrice)}
                          </span>
                        </div>
                      )}
                    </div>

                    {(row.discount > 0 || row.tax > 0) && (
                      <p className="mt-2 text-[14px] text-sakura-muted tabular-nums">
                        {row.discount > 0 && `Discount: ${formatPkr(row.discount)}`}
                        {row.discount > 0 && row.tax > 0 && ' · '}
                        {row.tax > 0 && `Tax: ${formatPkr(row.tax)}`}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        onClick={() => onEditSale(sale)}
                        className="min-h-[38px] text-[15px] font-medium text-sakura-accent hover:underline"
                      >
                        Edit
                      </button>
                      {sale.status !== 'Cancelled' && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(sale)}
                          className="min-h-[38px] text-[15px] font-medium text-sakura-pending hover:underline"
                        >
                          Cancel Sale
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(sale)}
                        className="min-h-[38px] text-[15px] font-medium text-sakura-cancelled hover:underline"
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title={`Cancel ${cancelTarget?.saleNumber ?? cancelTarget?.id.slice(0, 8) ?? 'sale'}?`}
        description="This sale will remain in your history marked as Cancelled and will be excluded from revenue and performance reports."
        confirmLabel="Cancel Sale"
        tone="danger"
        busy={busy}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.saleNumber ?? deleteTarget?.id.slice(0, 8) ?? 'sale'} permanently?`}
        description="This permanently removes the transaction and all associated service line items. Dashboard figures and reports will recalculate immediately."
        confirmLabel="Delete Permanently"
        tone="danger"
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
