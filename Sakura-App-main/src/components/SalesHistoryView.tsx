import { useState } from 'react';
import { Download, Edit2, Plus, Trash2, XCircle } from 'lucide-react';
import type { Sale, Service } from '../types/domain';
import { api, ApiError, type FilterQueryParams } from '../lib/api';
import { formatDisplayDate, formatPkr } from '../utils/format';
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
      const label = deleteTarget.saleNumber;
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
      const label = cancelTarget.saleNumber;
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
  const completedRevenue = completedInView.reduce((acc, s) => acc + s.totalAmount, 0);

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
              <table className="w-full min-w-[920px] border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-sakura-border text-[12px] font-medium text-sakura-muted">
                    <th className="px-4 py-3.5 font-medium">Sale ID</th>
                    <th className="px-4 py-3.5 font-medium">Sale Date</th>
                    <th className="px-4 py-3.5 font-medium">Service Name</th>
                    <th className="px-4 py-3.5 text-right font-medium">Qty</th>
                    <th className="px-4 py-3.5 text-right font-medium">Unit Price</th>
                    <th className="px-4 py-3.5 text-right font-medium">Discount</th>
                    <th className="px-4 py-3.5 text-right font-medium">Total</th>
                    <th className="px-4 py-3.5 font-medium">Status</th>
                    <th className="px-4 py-3.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sakura-border">
                  {sales.map((sale) => (
                    <tr key={sale.id} className="align-top transition-colors hover:bg-sakura-blush/50">
                      <td className="px-4 py-3.5 font-mono text-[12px] text-sakura-ink tabular-nums whitespace-nowrap">
                        {sale.saleNumber}
                      </td>
                      <td className="px-4 py-3.5 text-[12px] text-sakura-muted tabular-nums whitespace-nowrap">
                        {formatDisplayDate(sale.saleDate)}
                      </td>
                      <td className="px-4 py-3.5 text-sakura-ink">
                        <div className="space-y-1">
                          {sale.items.map((item) => (
                            <div key={item.id} className="leading-snug">
                              {item.serviceNameSnapshot}
                            </div>
                          ))}
                        </div>
                        {sale.notes && (
                          <p className="mt-1 max-w-[260px] truncate text-[12px] text-sakura-muted">
                            {sale.notes}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[12px] text-sakura-ink tabular-nums">
                        <div className="space-y-1">
                          {sale.items.map((item) => (
                            <div key={item.id}>{item.quantity}</div>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[12px] text-sakura-muted tabular-nums whitespace-nowrap">
                        <div className="space-y-1">
                          {sale.items.map((item) => (
                            <div key={item.id}>{formatPkr(item.unitPrice)}</div>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[12px] text-sakura-muted tabular-nums whitespace-nowrap">
                        {sale.discountAmount > 0 ? formatPkr(sale.discountAmount) : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-sakura-ink tabular-nums whitespace-nowrap">
                        {formatPkr(sale.totalAmount)}
                      </td>
                      <td className={`px-4 py-3.5 text-[12px] font-medium whitespace-nowrap ${statusTextClass(sale.status)}`}>
                        {sale.status}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => onEditSale(sale)}
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-sakura-accent hover:underline"
                          >
                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </button>
                          {sale.status !== 'Cancelled' && (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(sale)}
                              className="inline-flex items-center gap-1 text-[12px] font-medium text-sakura-pending hover:underline"
                              aria-label={`Cancel sale ${sale.saleNumber}`}
                            >
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Cancel
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(sale)}
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-sakura-cancelled hover:underline"
                            aria-label={`Delete sale ${sale.saleNumber}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile / Tablet Stacked Ledger */}
            <ul className="divide-y divide-sakura-border lg:hidden">
              {sales.map((sale) => (
                <li key={sale.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[12px] font-medium text-sakura-ink tabular-nums">
                        {sale.saleNumber}
                      </p>
                      <p className="mt-0.5 text-[12px] text-sakura-muted tabular-nums">
                        {formatDisplayDate(sale.saleDate)}
                        <span aria-hidden="true"> · </span>
                        <span className={`font-medium ${statusTextClass(sale.status)}`}>
                          {sale.status}
                        </span>
                      </p>
                    </div>
                    <p className="font-mono text-base font-semibold text-sakura-ink tabular-nums whitespace-nowrap">
                      {formatPkr(sale.totalAmount)}
                    </p>
                  </div>

                  <ul className="mt-3 space-y-1 text-[12px] text-sakura-ink">
                    {sale.items.map((item) => (
                      <li key={item.id} className="flex items-baseline justify-between gap-3">
                        <span className="truncate">
                          {item.serviceNameSnapshot} × {item.quantity}
                        </span>
                        <span className="font-mono text-sakura-muted tabular-nums whitespace-nowrap">
                          {formatPkr(item.unitPrice)} each
                        </span>
                      </li>
                    ))}
                  </ul>

                  {sale.discountAmount > 0 && (
                    <p className="mt-2 text-[12px] text-sakura-muted tabular-nums">
                      Discount: {formatPkr(sale.discountAmount)}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onEditSale(sale)}
                      className="min-h-[38px] text-[12px] font-medium text-sakura-accent hover:underline"
                    >
                      Edit
                    </button>
                    {sale.status !== 'Cancelled' && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(sale)}
                        className="min-h-[38px] text-[12px] font-medium text-sakura-pending hover:underline"
                      >
                        Cancel Sale
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(sale)}
                      className="min-h-[38px] text-[12px] font-medium text-sakura-cancelled hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title={`Cancel ${cancelTarget?.saleNumber ?? 'sale'}?`}
        description="This sale will remain in your history marked as Cancelled and will be excluded from revenue and performance reports."
        confirmLabel="Cancel Sale"
        tone="danger"
        busy={busy}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.saleNumber ?? 'sale'} permanently?`}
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
