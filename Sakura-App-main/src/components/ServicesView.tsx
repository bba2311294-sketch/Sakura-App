import { useMemo, useState, type FormEvent } from 'react';
import { Edit2, Plus, Power, Search, X } from 'lucide-react';
import type { Service, ServiceInput } from '../types/domain';
import { api, ApiError } from '../lib/api';
import { formatDisplayDate, formatPkr, roundPkr } from '../utils/format';
import { ConfirmModal } from './ConfirmModal';

interface ServicesViewProps {
  services: Service[];
  loading: boolean;
  onChanged: (message: string) => Promise<void>;
}

export function ServicesView({ services, loading, onChanged }: ServicesViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [toggleTarget, setToggleTarget] = useState<Service | null>(null);
  const [toggling, setToggling] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((svc) => {
      if (statusFilter === 'active' && !svc.isActive) return false;
      if (statusFilter === 'inactive' && svc.isActive) return false;
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) ||
        svc.description.toLowerCase().includes(q) ||
        formatPkr(svc.currentPrice).toLowerCase().includes(q)
      );
    });
  }, [services, search, statusFilter]);

  const openCreateForm = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setPriceInput('');
    setIsActive(true);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (service: Service) => {
    setEditing(service);
    setName(service.name);
    setDescription(service.description);
    setPriceInput(String(service.currentPrice));
    setIsActive(service.isActive);
    setFormError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
    setEditing(null);
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setFormError('Service name must be at least 2 characters long.');
      return;
    }

    const parsedPrice = Number(priceInput);
    if (priceInput.trim() === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setFormError('Please enter a valid price in PKR (0 or greater).');
      return;
    }

    const payload: ServiceInput = {
      name: trimmedName,
      description: description.trim(),
      currentPrice: roundPkr(parsedPrice),
      isActive,
    };

    setSaving(true);
    try {
      if (editing) {
        await api.updateService(editing.id, payload);
        setFormOpen(false);
        setEditing(null);
        await onChanged(`Updated "${payload.name}". Historical sales prices remain unchanged.`);
      } else {
        await api.createService(payload);
        setFormOpen(false);
        await onChanged(`Added "${payload.name}" to your service catalogue.`);
      }
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : 'Could not save the service. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget) return;
    setToggling(true);
    setPageError(null);
    try {
      const nextActive = !toggleTarget.isActive;
      await api.updateService(toggleTarget.id, { isActive: nextActive });
      const label = toggleTarget.name;
      setToggleTarget(null);
      await onChanged(
        nextActive
          ? `Reactivated "${label}". It is now available for new sales.`
          : `Deactivated "${label}". Historical sales remain intact.`,
      );
    } catch (err) {
      setPageError(
        err instanceof ApiError ? err.message : 'Could not update service status. Please try again.',
      );
      setToggleTarget(null);
    } finally {
      setToggling(false);
    }
  };

  const activeCount = services.filter((s) => s.isActive).length;
  const inactiveCount = services.length - activeCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-sakura-muted">
            {activeCount} active · {inactiveCount} inactive
          </p>
          <h1 className="mt-1 font-display text-2xl font-medium tracking-tight text-sakura-ink sm:text-3xl">
            Design Services
          </h1>
        </div>
        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-sakura-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sakura-accent-hover whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Service
        </button>
      </div>

      {pageError && (
        <div
          role="alert"
          className="rounded-xl border border-sakura-cancelled/30 bg-[#FDF3F4] px-4 py-3 text-sm text-sakura-cancelled"
        >
          {pageError}
        </div>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-sakura-border bg-sakura-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sakura-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search services by name, description, or price…"
            aria-label="Search design services"
            className="min-h-[42px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface py-2 pl-9 pr-3 text-sm text-sakura-ink placeholder:text-sakura-muted/70"
          />
        </div>
        <div
          className="flex items-center gap-1 self-start rounded-lg bg-sakura-blush p-1 sm:self-auto"
          role="group"
          aria-label="Filter services by status"
        >
          {(['all', 'active', 'inactive'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-sakura-surface text-sakura-ink shadow-sm'
                  : 'text-sakura-muted hover:text-sakura-ink'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Add / Edit Inline Panel */}
      {formOpen && (
        <section
          aria-label={editing ? 'Edit design service' : 'Add design service'}
          className="rounded-xl border border-sakura-border-strong bg-sakura-surface p-5 sm:p-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-medium text-sakura-ink">
                {editing ? 'Edit Design Service' : 'New Design Service'}
              </h2>
              <p className="mt-1 text-xs text-sakura-muted">
                Updating a current price never changes selling prices saved on past sales.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              className="rounded-lg p-1.5 text-sakura-muted hover:bg-sakura-blush hover:text-sakura-ink"
              aria-label="Close service form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-sakura-cancelled/30 bg-[#FDF3F4] px-4 py-3 text-sm text-sakura-cancelled"
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
            <div>
              <label htmlFor="service-name" className="block text-sm font-medium text-sakura-ink">
                Service Name <span className="text-sakura-cancelled">*</span>
              </label>
              <input
                id="service-name"
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Brand Identity Package"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3.5 py-2 text-sm text-sakura-ink"
              />
            </div>

            <div>
              <label htmlFor="service-price" className="block text-sm font-medium text-sakura-ink">
                Current Price (PKR) <span className="text-sakura-cancelled">*</span>
              </label>
              <input
                id="service-price"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                required
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                placeholder="e.g. 12000"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3.5 py-2 font-mono text-sm text-sakura-ink tabular-nums"
              />
              {priceInput.trim() !== '' && Number.isFinite(Number(priceInput)) && Number(priceInput) >= 0 && (
                <p className="mt-1 text-xs text-sakura-muted tabular-nums">
                  Displayed as {formatPkr(Number(priceInput))}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="service-desc" className="block text-sm font-medium text-sakura-ink">
                Description <span className="text-xs font-normal text-sakura-muted">(optional)</span>
              </label>
              <textarea
                id="service-desc"
                rows={3}
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Briefly describe deliverables or scope for your reference."
                className="mt-1.5 w-full rounded-lg border border-sakura-border-strong bg-sakura-surface px-3.5 py-2.5 text-sm text-sakura-ink"
              />
            </div>

            <div className="flex items-center gap-2.5 sm:col-span-2">
              <input
                id="service-active"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-sakura-border-strong accent-sakura-accent"
              />
              <label htmlFor="service-active" className="text-sm text-sakura-ink">
                Active (available for selection when recording new sales)
              </label>
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:col-span-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                className="min-h-[42px] rounded-lg border border-sakura-border-strong px-4 py-2 text-sm font-medium text-sakura-ink hover:bg-sakura-blush"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] rounded-lg bg-sakura-accent px-5 py-2 text-sm font-semibold text-white hover:bg-sakura-accent-hover disabled:opacity-60"
              >
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Service'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Services List */}
      <section className="rounded-xl border border-sakura-border bg-sakura-surface">
        {loading && services.length === 0 ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded bg-sakura-blush" />
            ))}
          </div>
        ) : filteredServices.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-lg font-medium text-sakura-ink">
              {services.length === 0 ? 'Your service catalogue is empty' : 'No matching services'}
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-sakura-muted">
              {services.length === 0
                ? 'Add your agency design services and default PKR rates so you can record sales quickly.'
                : 'Try adjusting your search query or status filter.'}
            </p>
            {services.length === 0 && (
              <button
                type="button"
                onClick={openCreateForm}
                className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-sakura-accent px-4 py-2 text-sm font-semibold text-white hover:bg-sakura-accent-hover"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add First Service
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-[16px]">
                <thead>
                  <tr className="border-b border-sakura-border text-[16px] font-medium text-sakura-muted">
                    <th className="px-5 py-3.5 font-medium">Service Name</th>
                    <th className="px-5 py-3.5 font-medium">Description</th>
                    <th className="px-5 py-3.5 text-right font-medium">Current Price</th>
                    <th className="px-5 py-3.5 font-medium">Status</th>
                    <th className="px-5 py-3.5 font-medium">Updated</th>
                    <th className="px-5 py-3.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sakura-border">
                  {filteredServices.map((svc) => (
                    <tr key={svc.id} className="transition-colors hover:bg-sakura-blush/50">
                      <td className="px-5 py-4 font-medium text-sakura-ink">{svc.name}</td>
                      <td className="max-w-[300px] truncate px-5 py-4 text-[16px] text-sakura-muted">
                        {svc.description || '—'}
                      </td>
                      <td className="px-5 py-4 text-right font-mono font-medium text-sakura-ink tabular-nums whitespace-nowrap">
                        {formatPkr(svc.currentPrice)}
                      </td>
                      <td
                        className={`px-5 py-4 text-[16px] font-medium whitespace-nowrap ${
                          svc.isActive ? 'text-sakura-completed' : 'text-sakura-muted'
                        }`}
                      >
                        {svc.isActive ? 'Active' : 'Inactive'}
                      </td>
                      <td className="px-5 py-4 text-[16px] text-sakura-muted tabular-nums whitespace-nowrap">
                        {formatDisplayDate(svc.updatedAt.slice(0, 10))}
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => openEditForm(svc)}
                            className="inline-flex items-center gap-1 text-[16px] font-medium text-sakura-accent hover:underline"
                          >
                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setToggleTarget(svc)}
                            className="inline-flex items-center gap-1 text-[16px] font-medium text-sakura-muted hover:text-sakura-ink"
                          >
                            <Power className="h-3.5 w-3.5" aria-hidden="true" />
                            {svc.isActive ? 'Deactivate' : 'Reactivate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <ul className="divide-y divide-sakura-border md:hidden">
              {filteredServices.map((svc) => (
                <li key={svc.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-sakura-ink">{svc.name}</p>
                      <p className="mt-0.5 text-[16px] text-sakura-muted">
                        <span className={svc.isActive ? 'text-sakura-completed' : 'text-sakura-muted'}>
                          {svc.isActive ? 'Active' : 'Inactive'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>Updated {formatDisplayDate(svc.updatedAt.slice(0, 10))}</span>
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold text-sakura-ink tabular-nums whitespace-nowrap">
                      {formatPkr(svc.currentPrice)}
                    </span>
                  </div>
                  {svc.description && (
                    <p className="mt-2 text-[16px] leading-relaxed text-sakura-muted">
                      {svc.description}
                    </p>
                  )}
                  <div className="mt-3 flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => openEditForm(svc)}
                      className="min-h-[38px] text-[16px] font-medium text-sakura-accent hover:underline"
                    >
                      Edit Service
                    </button>
                    <button
                      type="button"
                      onClick={() => setToggleTarget(svc)}
                      className="min-h-[38px] text-[16px] font-medium text-sakura-muted hover:text-sakura-ink"
                    >
                      {svc.isActive ? 'Deactivate' : 'Reactivate'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <ConfirmModal
        open={Boolean(toggleTarget)}
        title={toggleTarget?.isActive ? 'Deactivate service?' : 'Reactivate service?'}
        description={
          toggleTarget?.isActive
            ? `"${toggleTarget.name}" will be hidden from new sales, while all historical sales keep its original name and selling price.`
            : `"${toggleTarget?.name}" will become selectable again when recording new sales.`
        }
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Reactivate'}
        tone={toggleTarget?.isActive ? 'danger' : 'primary'}
        busy={toggling}
        onConfirm={handleConfirmToggle}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
