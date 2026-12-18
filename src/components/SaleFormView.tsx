import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import type { Sale, SaleInput, SaleStatus, Service } from '../types/domain';
import { api, ApiError } from '../lib/api';
import { formatPkr, fromPaisa, getKarachiToday, roundPkr, toPaisa } from '../utils/format';
import { ConfirmModal } from './ConfirmModal';

interface SaleFormViewProps {
  services: Service[];
  editingSale: Sale | null;
  onSaved: (message: string) => Promise<void>;
  onCancel: () => void;
  onGoToServices: () => void;
}

interface DraftLine {
  localId: string;
  serviceId: string;
  unitPrice: string;
  quantity: string;
  snapshotName?: string;
}

function makeLocalId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function SaleFormView({
  services,
  editingSale,
  onSaved,
  onCancel,
  onGoToServices,
}: SaleFormViewProps) {
  const [saleDate, setSaleDate] = useState(editingSale?.saleDate ?? getKarachiToday());
  const [status, setStatus] = useState<SaleStatus>(editingSale?.status ?? 'Completed');
  const [discountInput, setDiscountInput] = useState(
    editingSale ? String(editingSale.discountAmount) : '0',
  );
  const [notes, setNotes] = useState(editingSale?.notes ?? '');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [clientRequestId, setClientRequestId] = useState<string>(() => makeRequestId());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmCancelSale, setConfirmCancelSale] = useState(false);

  const activeServices = useMemo(() => services.filter((s) => s.isActive), [services]);

  useEffect(() => {
    if (editingSale) {
      setSaleDate(editingSale.saleDate);
      setStatus(editingSale.status);
      setDiscountInput(String(editingSale.discountAmount));
      setNotes(editingSale.notes ?? '');
      setLines(
        editingSale.items.map((item) => ({
          localId: makeLocalId(),
          serviceId: item.serviceId,
          unitPrice: String(item.unitPrice),
          quantity: String(item.quantity),
          snapshotName: item.serviceNameSnapshot,
        })),
      );
      setError(null);
      return;
    }

    setSaleDate(getKarachiToday());
    setStatus('Completed');
    setDiscountInput('0');
    setNotes('');
    setClientRequestId(makeRequestId());
    setError(null);
    if (activeServices.length > 0) {
      setLines([
        {
          localId: makeLocalId(),
          serviceId: activeServices[0].id,
          unitPrice: String(activeServices[0].currentPrice),
          quantity: '1',
        },
      ]);
    } else {
      setLines([]);
    }
  }, [editingSale, activeServices.length]);

  const serviceById = useMemo(
    () => new Map(services.map((s) => [s.id, s])),
    [services],
  );

  const calculations = useMemo(() => {
    let subtotalPaisa = 0;
    const lineTotals = lines.map((line) => {
      const price = Number(line.unitPrice);
      const qty = Number(line.quantity);
      if (!Number.isFinite(price) || price < 0 || !Number.isInteger(qty) || qty < 1) {
        return 0;
      }
      const linePaisa = toPaisa(price) * qty;
      subtotalPaisa += linePaisa;
      return fromPaisa(linePaisa);
    });
    const discount = Number(discountInput);
    const validDiscountPaisa = Number.isFinite(discount) && discount >= 0 ? toPaisa(discount) : 0;
    const grandTotalPaisa = Math.max(0, subtotalPaisa - validDiscountPaisa);
    return {
      lineTotals,
      subtotalAmount: fromPaisa(subtotalPaisa),
      discountAmount: fromPaisa(validDiscountPaisa),
      grandTotal: fromPaisa(grandTotalPaisa),
      discountExceeds: validDiscountPaisa > subtotalPaisa,
    };
  }, [lines, discountInput]);

  const handleSelectService = (localId: string, nextServiceId: string) => {
    const svc = serviceById.get(nextServiceId);
    setLines((prev) =>
      prev.map((line) =>
        line.localId === localId
          ? {
              ...line,
              serviceId: nextServiceId,
              unitPrice: svc ? String(svc.currentPrice) : line.unitPrice,
              snapshotName: svc?.name ?? line.snapshotName,
            }
          : line,
      ),
    );
  };

  const handleUpdateLine = (localId: string, field: 'unitPrice' | 'quantity', value: string) => {
    setLines((prev) =>
      prev.map((line) => (line.localId === localId ? { ...line, [field]: value } : line)),
    );
  };

  const handleAddLine = () => {
    const defaultService = activeServices[0];
    if (!defaultService) return;
    setLines((prev) => [
      ...prev,
      {
        localId: makeLocalId(),
        serviceId: defaultService.id,
        unitPrice: String(defaultService.currentPrice),
        quantity: '1',
      },
    ]);
  };

  const handleRemoveLine = (localId: string) => {
    setLines((prev) => prev.filter((l) => l.localId !== localId));
  };

  const validateAndBuildPayload = (): SaleInput | null => {
    if (!saleDate || !/^\d{4}-\d{2}-\d{2}$/.test(saleDate)) {
      setError('Please select a valid sale date.');
      return null;
    }
    if (lines.length === 0) {
      setError('Each sale must include at least one design service.');
      return null;
    }

    const items: SaleInput['items'] = [];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line.serviceId) {
        setError(`Row ${i + 1}: Please select a design service.`);
        return null;
      }
      const price = Number(line.unitPrice);
      if (line.unitPrice.trim() === '' || !Number.isFinite(price) || price < 0) {
        setError(`Row ${i + 1}: Selling price cannot be negative or empty.`);
        return null;
      }
      const qty = Number(line.quantity);
      if (line.quantity.trim() === '' || !Number.isInteger(qty) || qty < 1) {
        setError(`Row ${i + 1}: Quantity must be a positive whole number.`);
        return null;
      }
      items.push({
        serviceId: line.serviceId,
        unitPrice: roundPkr(price),
        quantity: qty,
      });
    }

    const discount = Number(discountInput === '' ? '0' : discountInput);
    if (!Number.isFinite(discount) || discount < 0) {
      setError('Discount amount cannot be negative.');
      return null;
    }
    if (toPaisa(discount) > toPaisa(calculations.subtotalAmount)) {
      setError('Discount amount cannot exceed the sale subtotal.');
      return null;
    }

    return {
      saleDate,
      status,
      discountAmount: roundPkr(discount),
      notes: notes.trim(),
      items,
      clientRequestId: editingSale ? undefined : clientRequestId,
    };
  };

  const performSave = async (payload: SaleInput) => {
    setSaving(true);
    setError(null);
    try {
      if (editingSale) {
        await api.updateSale(editingSale.id, payload);
        await onSaved(`Updated sale ${editingSale.saleNumber}. Dashboard totals recalculated.`);
      } else {
        const res = await api.createSale(payload);
        setClientRequestId(makeRequestId());
        await onSaved(
          res.duplicatePrevented
            ? `Sale ${res.sale.saleNumber} was already recorded.`
            : `Recorded sale ${res.sale.saleNumber} (${formatPkr(res.sale.totalAmount)}).`,
        );
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to save sale right now. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const payload = validateAndBuildPayload();
    if (!payload) return;

    // Ask for confirmation if changing an existing sale to Cancelled
    if (editingSale && editingSale.status !== 'Cancelled' && payload.status === 'Cancelled') {
      setConfirmCancelSale(true);
      return;
    }

    await performSave(payload);
  };

  const canCreateNewSale = activeServices.length > 0 || Boolean(editingSale);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-sakura-muted">
            {editingSale ? `Editing ${editingSale.saleNumber}` : 'New Transaction · Asia/Karachi'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-medium tracking-tight text-sakura-ink sm:text-3xl">
            {editingSale ? 'Edit Sale Record' : 'Record New Sale'}
          </h1>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-[40px] items-center gap-1.5 self-start rounded-lg px-3 py-2 text-sm font-medium text-sakura-muted hover:bg-sakura-blush hover:text-sakura-ink sm:self-auto"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </button>
      </div>

      {!canCreateNewSale ? (
        <section className="rounded-xl border border-sakura-border bg-sakura-surface px-6 py-14 text-center">
          <h2 className="font-display text-xl font-medium text-sakura-ink">
            Add an active service first
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-sakura-muted">
            You need at least one active design service in your catalogue before recording a sale.
          </p>
          <button
            type="button"
            onClick={onGoToServices}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-sakura-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-sakura-accent-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Go to Services
          </button>
        </section>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-sakura-cancelled/30 bg-[#FDF3F4] px-4 py-3 text-sm text-sakura-cancelled"
            >
              {error}
            </div>
          )}

          {/* Sale Details */}
          <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5 sm:p-6">
            <h2 className="font-display text-lg font-medium text-sakura-ink">Transaction Details</h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="sale-date" className="block text-sm font-medium text-sakura-ink">
                  Sale Date <span className="text-sakura-cancelled">*</span>
                </label>
                <input
                  id="sale-date"
                  type="date"
                  required
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3 py-2 font-mono text-sm text-sakura-ink tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="sale-status" className="block text-sm font-medium text-sakura-ink">
                  Sale Status <span className="text-sakura-cancelled">*</span>
                </label>
                <select
                  id="sale-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SaleStatus)}
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3 py-2 text-sm text-sakura-ink"
                >
                  <option value="Completed">Completed (counts toward revenue)</option>
                  <option value="Pending">Pending (excluded from revenue)</option>
                  <option value="Cancelled">Cancelled (excluded from all totals)</option>
                </select>
              </div>

              <div>
                <label htmlFor="sale-discount" className="block text-sm font-medium text-sakura-ink">
                  Overall Discount (PKR)
                </label>
                <input
                  id="sale-discount"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3 py-2 font-mono text-sm text-sakura-ink tabular-nums"
                />
                {calculations.discountExceeds && (
                  <p className="mt-1 text-xs text-sakura-cancelled">
                    Discount exceeds the subtotal.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Line Items */}
          <section className="rounded-xl border border-sakura-border bg-sakura-surface p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-lg font-medium text-sakura-ink">
                  Services in This Sale
                </h2>
                <p className="text-xs text-sakura-muted">
                  Prices auto-fill from your catalogue and may be adjusted for this sale only.
                </p>
              </div>
              {activeServices.length > 0 && (
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 self-start rounded-lg border border-sakura-border-strong bg-sakura-surface px-3.5 py-2 text-xs font-semibold text-sakura-ink hover:bg-sakura-blush sm:self-auto whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Another Service
                </button>
              )}
            </div>

            <div className="mt-5 divide-y divide-sakura-border">
              {lines.map((line, index) => {
                const currentSvc = serviceById.get(line.serviceId);
                const optionServices = [...activeServices];
                if (
                  line.serviceId &&
                  !optionServices.some((s) => s.id === line.serviceId)
                ) {
                  optionServices.unshift(
                    currentSvc ?? {
                      id: line.serviceId,
                      name: line.snapshotName ?? 'Archived Service',
                      description: '',
                      currentPrice: Number(line.unitPrice) || 0,
                      isActive: false,
                      createdAt: '',
                      updatedAt: '',
                    },
                  );
                }

                return (
                  <div
                    key={line.localId}
                    className="grid grid-cols-1 gap-3 py-4 first:pt-1 last:pb-1 sm:grid-cols-12 sm:items-end"
                  >
                    <div className="sm:col-span-5">
                      <label
                        htmlFor={`line-svc-${line.localId}`}
                        className="block text-xs font-medium text-sakura-muted"
                      >
                        Service {index + 1}
                      </label>
                      <select
                        id={`line-svc-${line.localId}`}
                        value={line.serviceId}
                        onChange={(e) => handleSelectService(line.localId, e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3 py-2 text-sm text-sakura-ink"
                      >
                        {optionServices.map((svc) => (
                          <option key={svc.id} value={svc.id}>
                            {svc.name} ({formatPkr(svc.currentPrice)})
                            {svc.isActive ? '' : ' — Inactive'}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`line-price-${line.localId}`}
                        className="block text-xs font-medium text-sakura-muted"
                      >
                        Unit Price (PKR)
                      </label>
                      <input
                        id={`line-price-${line.localId}`}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        value={line.unitPrice}
                        onChange={(e) => handleUpdateLine(line.localId, 'unitPrice', e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3 py-2 font-mono text-sm text-sakura-ink tabular-nums"
                      />
                    </div>

                    <div className="sm:col-span-1">
                      <label
                        htmlFor={`line-qty-${line.localId}`}
                        className="block text-xs font-medium text-sakura-muted"
                      >
                        Qty
                      </label>
                      <input
                        id={`line-qty-${line.localId}`}
                        type="number"
                        inputMode="numeric"
                        min="1"
                        step="1"
                        value={line.quantity}
                        onChange={(e) => handleUpdateLine(line.localId, 'quantity', e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-2.5 py-2 text-center font-mono text-sm text-sakura-ink tabular-nums"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 sm:col-span-3 sm:justify-end">
                      <div className="sm:text-right">
                        <p className="text-xs text-sakura-muted">Line Subtotal</p>
                        <p className="font-mono text-sm font-semibold text-sakura-ink tabular-nums">
                          {formatPkr(calculations.lineTotals[index] ?? 0)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(line.localId)}
                        disabled={lines.length === 1}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-sakura-muted transition-colors hover:bg-[#FDF3F4] hover:text-sakura-cancelled disabled:cursor-not-allowed disabled:opacity-30"
                        aria-label={`Remove service line ${index + 1}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Notes */}
            <div className="mt-5 border-t border-sakura-border pt-5">
              <label htmlFor="sale-notes" className="block text-sm font-medium text-sakura-ink">
                Notes <span className="text-xs font-normal text-sakura-muted">(optional)</span>
              </label>
              <textarea
                id="sale-notes"
                rows={2}
                maxLength={600}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Client reference, invoice note, or payment detail."
                className="mt-1.5 w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3.5 py-2 text-sm text-sakura-ink"
              />
            </div>
          </section>

          {/* Summary & Submit */}
          <section className="flex flex-col gap-5 rounded-xl border border-sakura-border bg-sakura-blush/55 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between gap-10 sm:justify-start">
                <span className="text-sakura-muted">Subtotal</span>
                <span className="font-mono text-sakura-ink tabular-nums">
                  {formatPkr(calculations.subtotalAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-10 sm:justify-start">
                <span className="text-sakura-muted">Discount</span>
                <span className="font-mono text-sakura-ink tabular-nums">
                  − {formatPkr(calculations.discountAmount)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-10 border-t border-sakura-border-strong pt-2 sm:justify-start">
                <span className="font-semibold text-sakura-ink">Grand Total</span>
                <span className="font-mono text-2xl font-semibold text-sakura-ink tabular-nums">
                  {formatPkr(calculations.grandTotal)}
                </span>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button
                type="button"
                onClick={onCancel}
                disabled={saving}
                className="min-h-[46px] rounded-lg border border-sakura-border-strong bg-sakura-surface px-5 py-2.5 text-sm font-medium text-sakura-ink hover:bg-sakura-blush disabled:opacity-60"
              >
                Discard
              </button>
              <button
                type="submit"
                disabled={saving || calculations.discountExceeds}
                className="min-h-[46px] rounded-lg bg-sakura-accent px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sakura-accent-hover disabled:opacity-60 whitespace-nowrap"
              >
                {saving
                  ? 'Saving…'
                  : editingSale
                    ? 'Save Sale Changes'
                    : 'Record Sale'}
              </button>
            </div>
          </section>
        </form>
      )}

      <ConfirmModal
        open={confirmCancelSale}
        title="Mark this sale as Cancelled?"
        description={`Cancelled sales are excluded from revenue and sales performance totals across the dashboard and reports.`}
        confirmLabel="Confirm Cancellation"
        tone="danger"
        busy={saving}
        onConfirm={async () => {
          setConfirmCancelSale(false);
          const payload = validateAndBuildPayload();
          if (payload) {
            await performSave(payload);
          }
        }}
        onCancel={() => setConfirmCancelSale(false)}
      />
    </div>
  );
}
