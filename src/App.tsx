/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  Database,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  PlusCircle,
  X,
} from 'lucide-react';
import { BookingsView } from './components/BookingsView';
import { DashboardView } from './components/DashboardView';
import { LoginScreen } from './components/LoginScreen';
import { ReportsView } from './components/ReportsView';
import { SaleFormView } from './components/SaleFormView';
import { SakuraMark } from './components/SakuraMark';
import { SalesHistoryView } from './components/SalesHistoryView';
import { ServicesView } from './components/ServicesView';
import { api, ApiError, setAuthToken, setOnUnauthorized, type FilterQueryParams } from './lib/api';
import type {
  AnalyticsResponse,
  AppPage,
  AuthUser,
  Sale,
  Service,
} from './types/domain';

const DEFAULT_FILTERS: FilterQueryParams = {
  preset: 'all',
  serviceId: 'all',
  status: 'all',
  search: '',
};

const NAV_ITEMS: Array<{ id: AppPage; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'services', label: 'Services', icon: Briefcase },
  { id: 'add-sale', label: 'Add Sale', icon: PlusCircle },
  { id: 'sales-history', label: 'Sales History', icon: History },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'bookings', label: 'Bookings', icon: CalendarCheck },
];

export default function App() {
  const [booting, setBooting] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  const [page, setPage] = useState<AppPage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<Sale | null>(null);

  const [services, setServices] = useState<Service[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [filters, setFilters] = useState<FilterQueryParams>(DEFAULT_FILTERS);

  const [loadingServices, setLoadingServices] = useState(false);
  const [loadingSales, setLoadingSales] = useState(false);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [salesError, setSalesError] = useState<string | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [downloadingBackup, setDownloadingBackup] = useState(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const checkStatus = useCallback(async () => {
    setBooting(true);
    setBootError(null);
    try {
      const status = await api.getAuthStatus();
      setNeedsSetup(status.needsSetup);
      const existingUser = await api.getExistingSessionUser();
      if (existingUser) {
        setUser(existingUser);
      }
    } catch (err) {
      setBootError(
        err instanceof ApiError ? err.message : 'Unable to connect to Sakura server.',
      );
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      setUser(null);
      setServices([]);
      setSales([]);
      setAnalytics(null);
      setEditingSale(null);
      checkStatus();
    });
    checkStatus();
    return () => setOnUnauthorized(null);
  }, [checkStatus]);

  const fetchServices = useCallback(async () => {
    setLoadingServices(true);
    try {
      const data = await api.getServices();
      setServices(data.services);
    } finally {
      setLoadingServices(false);
    }
  }, []);

  const fetchSales = useCallback(async (activeFilters: FilterQueryParams) => {
    setLoadingSales(true);
    setSalesError(null);
    try {
      const data = await api.getSales(activeFilters);
      setSales(data.sales);
    } catch (err) {
      setSalesError(err instanceof ApiError ? err.message : 'Failed to load sales history.');
    } finally {
      setLoadingSales(false);
    }
  }, []);

  const fetchAnalytics = useCallback(async (activeFilters: FilterQueryParams) => {
    setLoadingAnalytics(true);
    setAnalyticsError(null);
    try {
      const data = await api.getAnalytics({
        preset: activeFilters.preset,
        from: activeFilters.from,
        to: activeFilters.to,
        serviceId: activeFilters.serviceId,
      });
      setAnalytics(data);
    } catch (err) {
      setAnalyticsError(
        err instanceof ApiError ? err.message : 'Failed to calculate revenue analytics.',
      );
    } finally {
      setLoadingAnalytics(false);
    }
  }, []);

  const refreshAll = useCallback(
    async (activeFilters: FilterQueryParams = filters) => {
      await Promise.all([
        fetchServices(),
        fetchSales(activeFilters),
        fetchAnalytics(activeFilters),
      ]);
    },
    [fetchServices, fetchSales, fetchAnalytics, filters],
  );

  // Initial load after sign-in
  useEffect(() => {
    if (!user) return;
    fetchServices().catch(() => {});
  }, [user, fetchServices]);

  useEffect(() => {
    if (!user) return;
    const handle = window.setTimeout(() => {
      fetchSales(filters);
      fetchAnalytics(filters);
    }, filters.search ? 180 : 0);
    return () => window.clearTimeout(handle);
  }, [user, filters, fetchSales, fetchAnalytics]);

  const handleNavigate = (nextPage: AppPage) => {
    if (nextPage === 'add-sale') {
      setEditingSale(null);
    }
    setPage(nextPage);
    setMobileMenuOpen(false);
  };

  const handleEditSale = (sale: Sale) => {
    setEditingSale(sale);
    setPage('add-sale');
    setMobileMenuOpen(false);
  };

  const handleSaleSaved = async (message: string) => {
    setEditingSale(null);
    await refreshAll(filters);
    setPage('sales-history');
    showToast(message);
  };

  const handleServicesChanged = async (message: string) => {
    await refreshAll(filters);
    showToast(message);
  };

  const handleSalesChanged = async (message: string) => {
    await refreshAll(filters);
    showToast(message);
  };

  const handleSignOut = async () => {
    try {
      await api.logout();
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setUser(null);
    setServices([]);
    setSales([]);
    setAnalytics(null);
    setEditingSale(null);
    setPage('dashboard');
    setMobileMenuOpen(false);
    checkStatus();
  };

  const handleSidebarBackup = async () => {
    setDownloadingBackup(true);
    try {
      await api.downloadBackup();
      showToast('Backup file downloaded.');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to download backup.');
    } finally {
      setDownloadingBackup(false);
    }
  };

  if (booting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-sakura-canvas px-6">
        <SakuraMark className="h-10 w-10" />
        <p className="mt-4 font-display text-lg text-sakura-ink">Sakura Design Agency</p>
        <p className="mt-1 text-xs text-sakura-muted">Preparing workspace…</p>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-sakura-canvas px-6 text-center">
        <SakuraMark className="h-10 w-10" />
        <h1 className="mt-4 font-display text-2xl font-medium text-sakura-ink">
          Unable to load workspace
        </h1>
        <p className="mt-2 max-w-sm text-sm text-sakura-muted">{bootError}</p>
        <button
          type="button"
          onClick={checkStatus}
          className="mt-6 min-h-[44px] rounded-lg bg-sakura-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-sakura-accent-hover"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        needsSetup={needsSetup}
        onAuthenticated={(authedUser) => {
          setNeedsSetup(false);
          setUser(authedUser);
          setPage('dashboard');
          showToast('Welcome back to Sakura Design Agency.');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-sakura-canvas text-sakura-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-[252px] lg:flex-col lg:border-r lg:border-sakura-border lg:bg-sakura-surface">
        <div className="flex h-16 items-center gap-2.5 px-6">
          <SakuraMark className="h-6 w-6 shrink-0" />
          <span className="font-display text-lg font-medium tracking-tight text-sakura-ink whitespace-nowrap">
            Sakura
          </span>
        </div>

        <div className="px-4 pb-4 pt-1">
          <button
            type="button"
            onClick={() => handleNavigate('add-sale')}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-sakura-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sakura-accent-hover whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add New Sale
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-1 px-3 py-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sakura-petal text-sakura-accent'
                    : 'text-sakura-muted hover:bg-sakura-blush hover:text-sakura-ink'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-sakura-border p-4">
          <p className="truncate text-xs font-medium text-sakura-ink">{user.email}</p>
          <p className="mt-0.5 text-xs text-sakura-muted">Owner · Karachi</p>
          <div className="mt-3 flex flex-col gap-1">
            <button
              type="button"
              onClick={handleSidebarBackup}
              disabled={downloadingBackup}
              className="flex min-h-[38px] items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-sakura-muted transition-colors hover:bg-sakura-blush hover:text-sakura-ink disabled:opacity-50"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              {downloadingBackup ? 'Downloading…' : 'Download Backup'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex min-h-[38px] items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-sakura-muted transition-colors hover:bg-[#FDF3F4] hover:text-sakura-cancelled"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Sticky Top Bar (well under 15% viewport height) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-sakura-border bg-sakura-surface/95 px-4 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => handleNavigate('dashboard')}
          className="flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <SakuraMark className="h-5 w-5" />
          <span className="font-display text-lg font-medium text-sakura-ink">Sakura</span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleNavigate('add-sale')}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-sakura-accent px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Sale
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-sakura-border text-sakura-ink hover:bg-sakura-blush"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#1F1C1D]/35 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <nav
            aria-label="Mobile navigation"
            className="ml-auto flex h-full w-72 max-w-[85vw] flex-col bg-sakura-surface p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-sakura-border pb-4">
              <div className="flex items-center gap-2">
                <SakuraMark className="h-5 w-5" />
                <span className="font-display text-lg font-medium text-sakura-ink">Sakura</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-sakura-muted hover:bg-sakura-blush"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`flex min-h-[46px] w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-sakura-petal text-sakura-accent'
                        : 'text-sakura-ink hover:bg-sakura-blush'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="border-t border-sakura-border pt-4">
              <p className="truncate text-xs font-medium text-sakura-ink">{user.email}</p>
              <p className="mt-0.5 text-xs text-sakura-muted">Owner · Karachi, Pakistan</p>
              <button
                type="button"
                onClick={handleSidebarBackup}
                disabled={downloadingBackup}
                className="mt-3 flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 text-xs font-medium text-sakura-muted hover:bg-sakura-blush hover:text-sakura-ink"
              >
                <Database className="h-4 w-4" aria-hidden="true" />
                Download Backup
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 text-xs font-medium text-sakura-cancelled hover:bg-[#FDF3F4]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          </nav>
        </div>
      )}

      {/* Main Content */}
      <main className="px-4 py-6 sm:px-6 lg:ml-[252px] lg:px-10 lg:py-8">
        <div className="mx-auto max-w-[1220px]">
          {toast && (
            <div
              role="status"
              aria-live="polite"
              className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-sakura-completed/25 bg-[#F2F9F5] px-4 py-3 text-sm text-sakura-completed"
            >
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                {toast}
              </span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="rounded p-1 hover:bg-white/60"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {page === 'dashboard' && (
            <DashboardView
              analytics={analytics}
              recentSales={sales}
              services={services}
              filters={filters}
              loading={loadingAnalytics || loadingSales}
              error={analyticsError ?? salesError}
              onFiltersChange={setFilters}
              onResetFilters={() => setFilters(DEFAULT_FILTERS)}
              onNavigate={handleNavigate}
              onEditSale={handleEditSale}
              onRetry={() => refreshAll(filters)}
            />
          )}

          {page === 'services' && (
            <ServicesView
              services={services}
              loading={loadingServices}
              onChanged={handleServicesChanged}
            />
          )}

          {page === 'add-sale' && (
            <SaleFormView
              services={services}
              editingSale={editingSale}
              onSaved={handleSaleSaved}
              onCancel={() => {
                setEditingSale(null);
                setPage('sales-history');
              }}
              onGoToServices={() => handleNavigate('services')}
            />
          )}

          {page === 'sales-history' && (
            <SalesHistoryView
              sales={sales}
              services={services}
              filters={filters}
              loading={loadingSales}
              error={salesError}
              onFiltersChange={setFilters}
              onResetFilters={() => setFilters(DEFAULT_FILTERS)}
              onAddSale={() => handleNavigate('add-sale')}
              onEditSale={handleEditSale}
              onChanged={handleSalesChanged}
              onRetry={() => refreshAll(filters)}
            />
          )}

          {page === 'reports' && (
            <ReportsView
              analytics={analytics}
              services={services}
              filters={filters}
              loading={loadingAnalytics}
              error={analyticsError}
              onFiltersChange={setFilters}
              onResetFilters={() => setFilters(DEFAULT_FILTERS)}
              onRetry={() => refreshAll(filters)}
            />
          )}

          {page === 'bookings' && <BookingsView />}
        </div>
      </main>
    </div>
  );
}
