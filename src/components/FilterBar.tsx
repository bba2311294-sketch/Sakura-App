import { RotateCcw, Search } from 'lucide-react';
import type { DatePreset, SaleStatus, Service } from '../types/domain';
import type { FilterQueryParams } from '../lib/api';

interface FilterBarProps {
  filters: FilterQueryParams;
  services: Service[];
  showSearch?: boolean;
  showStatus?: boolean;
  onChange: (next: FilterQueryParams) => void;
  onReset: () => void;
}

const PRESETS: Array<{ value: DatePreset; label: string }> = [
  { value: 'all', label: 'All Time' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This Week' },
  { value: 'month', label: 'This Month' },
  { value: 'year', label: 'This Year' },
  { value: 'custom', label: 'Custom' },
];

export function FilterBar({
  filters,
  services,
  showSearch = false,
  showStatus = false,
  onChange,
  onReset,
}: FilterBarProps) {
  const hasActiveFilters =
    filters.preset !== 'all' ||
    Boolean(filters.from) ||
    Boolean(filters.to) ||
    (filters.serviceId && filters.serviceId !== 'all') ||
    (showStatus && filters.status && filters.status !== 'all') ||
    (showSearch && Boolean(filters.search?.trim()));

  return (
    <div className="rounded-xl border border-sakura-border bg-sakura-surface p-4">
      <div className="flex flex-col gap-3">
        {/* Segmented Date Presets */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap items-center gap-1 rounded-lg bg-sakura-blush p-1"
            role="group"
            aria-label="Filter by date range"
          >
            {PRESETS.map((preset) => {
              const active = filters.preset === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() =>
                    onChange({
                      ...filters,
                      preset: preset.value,
                      from: preset.value === 'custom' ? filters.from : undefined,
                      to: preset.value === 'custom' ? filters.to : undefined,
                    })
                  }
                  className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-sakura-surface text-sakura-ink shadow-sm'
                      : 'text-sakura-muted hover:text-sakura-ink'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 self-start rounded-lg px-3 py-1.5 text-xs font-medium text-sakura-accent transition-colors hover:bg-sakura-petal lg:self-auto whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Filters
            </button>
          )}
        </div>

        {/* Custom dates + service + status + search */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {filters.preset === 'custom' && (
            <>
              <div className="flex flex-col gap-1">
                <label htmlFor="filter-from" className="text-xs font-medium text-sakura-muted">
                  From Date
                </label>
                <input
                  id="filter-from"
                  type="date"
                  value={filters.from ?? ''}
                  onChange={(e) => onChange({ ...filters, from: e.target.value || undefined })}
                  className="min-h-[42px] rounded-lg border border-sakura-border-strong bg-sakura-surface px-3 py-2 text-sm text-sakura-ink font-mono tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="filter-to" className="text-xs font-medium text-sakura-muted">
                  To Date
                </label>
                <input
                  id="filter-to"
                  type="date"
                  value={filters.to ?? ''}
                  onChange={(e) => onChange({ ...filters, to: e.target.value || undefined })}
                  className="min-h-[42px] rounded-lg border border-sakura-border-strong bg-sakura-surface px-3 py-2 text-sm text-sakura-ink font-mono tabular-nums"
                />
              </div>
            </>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor="filter-service" className="text-xs font-medium text-sakura-muted">
              Design Service
            </label>
            <select
              id="filter-service"
              value={filters.serviceId ?? 'all'}
              onChange={(e) => onChange({ ...filters, serviceId: e.target.value })}
              className="min-h-[42px] rounded-lg border border-sakura-border-strong bg-sakura-surface px-3 py-2 text-sm text-sakura-ink"
            >
              <option value="all">All Services</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                  {service.isActive ? '' : ' (Inactive)'}
                </option>
              ))}
            </select>
          </div>

          {showStatus && (
            <div className="flex flex-col gap-1">
              <label htmlFor="filter-status" className="text-xs font-medium text-sakura-muted">
                Sale Status
              </label>
              <select
                id="filter-status"
                value={filters.status ?? 'all'}
                onChange={(e) =>
                  onChange({ ...filters, status: e.target.value as SaleStatus | 'all' })
                }
                className="min-h-[42px] rounded-lg border border-sakura-border-strong bg-sakura-surface px-3 py-2 text-sm text-sakura-ink"
              >
                <option value="all">All Statuses</option>
                <option value="Completed">Completed</option>
                <option value="Pending">Pending</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          )}

          {showSearch && (
            <div
              className={`flex flex-col gap-1 ${
                filters.preset === 'custom' ? 'sm:col-span-2 lg:col-span-4' : 'sm:col-span-2 lg:col-span-2'
              }`}
            >
              <label htmlFor="filter-search" className="text-xs font-medium text-sakura-muted">
                Search Records
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sakura-muted"
                  aria-hidden="true"
                />
                <input
                  id="filter-search"
                  type="search"
                  placeholder="Search by Sale ID, service name, date, or notes…"
                  value={filters.search ?? ''}
                  onChange={(e) => onChange({ ...filters, search: e.target.value })}
                  className="min-h-[42px] w-full rounded-lg border border-sakura-border-strong bg-sakura-surface py-2 pl-9 pr-3 text-sm text-sakura-ink placeholder:text-sakura-muted/70"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
