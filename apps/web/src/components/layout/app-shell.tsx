'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Building2,
  Circle,
  ClipboardList,
  CreditCard,
  FileText,
  History,
  KeyRound,
  Keyboard,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Recycle,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tag,
  Truck,
  User,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';
import { PERMISSIONS, ROLES } from '@erp/shared';
import { useAuth } from '@/context/auth-context';
import { getNavigationForRoles } from '@/lib/navigation';
import { apiRequest, prefetchApi } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/badge';
import { ShurayaLogoMark } from '@/components/ui/shuraya-logo';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Building2,
  ClipboardList,
  CreditCard,
  FileText,
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  Package,
  Receipt,
  Recycle,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tag,
  Truck,
  User,
  UserCog,
  Users,
  Wallet,
  Warehouse,
  Wrench,
};

function DynamicIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICON_MAP[name] || Circle;
  return <Icon className={className} />;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

// Exact GET endpoints fetched by each portal page — prefetched on hover & idle role warm-up
const ROUTE_PREFETCH_ENDPOINTS: Record<string, string[]> = {
  '/orders': ['/orders?limit=50', '/inventory/locations'],
  '/dealers': ['/dealers?limit=50'],
  '/items': ['/inventory/items?limit=100', '/inventory/uoms', '/inventory/categories'],
  '/items/finished-goods': [
    '/inventory/items?limit=100&itemType=FINISHED_GOOD',
    '/inventory/uoms',
    '/inventory/categories',
  ],
  '/items/raw-materials': [
    '/inventory/items?limit=100&itemType=RAW_MATERIAL',
    '/inventory/uoms',
    '/inventory/categories',
  ],
  '/inventory': ['/inventory/balances?', '/inventory/locations'],
  '/inventory/warehouses': ['/inventory/locations', '/inventory/balances?'],
  '/inventory/transfers': ['/inventory/locations', '/inventory/items?limit=100', '/inventory/adjustments?limit=50'],
  '/suppliers': ['/purchasing/suppliers?limit=100'],
  '/purchases': ['/purchasing/purchase-orders?limit=50', '/inventory/locations'],
  '/employees': ['/employees?limit=100'],
  '/manufacturing/job-cards': ['/job-cards?limit=50', '/inventory/items?limit=100', '/inventory/locations'],
  '/scrap': ['/scrap?limit=50', '/scrap/summary', '/inventory/locations'],
  '/finance/payments': ['/finance/payments?limit=50', '/dealers?limit=100'],
  '/finance/invoices': ['/reports/sales-register?'],
  '/finance/expenses': ['/finance/expenses?limit=50', '/finance/expense-categories'],
  '/finance/ledger': ['/dealers?limit=100'],
  '/reports': ['/reports/sales?', '/reports/inward-outward?'],
  '/notifications': ['/notifications'],
  '/admin/offers': ['/offers'],
  '/admin/users': ['/users?limit=50', '/roles'],
  '/admin/roles': ['/roles'],
  '/admin/audit-logs': ['/audit-logs?page=1&limit=25'],
  '/admin/settings': ['/settings'],
  '/dealer/place-order': ['/inventory/items?limit=100', '/offers/active'],
  '/dealer/orders': ['/orders?limit=50'],
  '/dealer/payments': ['/finance/payments?limit=50'],
  '/dealer/ledger': ['/finance/ledger/me?limit=100'],
  '/dealer/invoices': ['/finance/invoices?limit=50'],
  '/dealer/profile': ['/dealers/me'],
};

function prefetchRouteData(href: string, primaryRole?: string, dealerId?: string | null) {
  if (href === '/dealer/purchases' && dealerId) {
    prefetchApi(`/dealers/${dealerId}/purchases?limit=50`);
    return;
  }
  if (href === '/reports') {
    prefetchApi(primaryRole === ROLES.INVENTORY_MANAGER ? '/reports/inward-outward?' : '/reports/sales?');
    return;
  }
  const endpoints = ROUTE_PREFETCH_ENDPOINTS[href];
  if (!endpoints) return;
  for (const ep of endpoints) {
    prefetchApi(ep);
  }
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, can, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const gPrefixTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gPrefixActive = useRef(false);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Record<string, any[]> | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [branding, setBranding] = useState<{ businessName: string; businessLogo: string | null }>({
    businessName: 'Saraswati Agro Industries',
    businessLogo: null,
  });
  const [profilePopup, setProfilePopup] = useState<{
    id: string;
    dealerCode: string;
    businessName: string;
    updatedAt: string;
  } | null>(null);

  const navItems = useMemo(() => {
    if (!user) return [];
    return getNavigationForRoles(user.roles, user.permissions);
  }, [user]);

  const allowedHrefs = useMemo(() => new Set(navItems.map((n) => n.href)), [navItems]);

  const shortcutBindings = useMemo(() => {
    const primaryRole = user?.roles[0];
    const candidates: Array<{ keys: string; key: string; label: string; href: string }> = [
      { keys: 'G + D', key: 'd', label: 'Dashboard', href: '/dashboard' },
      {
        keys: 'G + P',
        key: 'p',
        label: primaryRole === ROLES.DEALER ? 'Place Order' : 'Products',
        href: primaryRole === ROLES.DEALER ? '/dealer/place-order' : '/items',
      },
      { keys: 'G + M', key: 'm', label: 'Raw Materials', href: '/items/raw-materials' },
      {
        keys: 'G + O',
        key: 'o',
        label: primaryRole === ROLES.DEALER ? 'My Orders' : 'Orders',
        href: primaryRole === ROLES.DEALER ? '/dealer/orders' : '/orders',
      },
      { keys: 'G + I', key: 'i', label: 'Inventory & Stock', href: '/inventory' },
      {
        keys: 'G + B',
        key: 'b',
        label: primaryRole === ROLES.DEALER ? 'My Invoices' : 'Bills & Sales Register',
        href: primaryRole === ROLES.DEALER ? '/dealer/invoices' : '/finance/invoices',
      },
      {
        keys: 'G + Y',
        key: 'y',
        label: primaryRole === ROLES.DEALER ? 'My Payments' : 'Payments & Receipts',
        href: primaryRole === ROLES.DEALER ? '/dealer/payments' : '/finance/payments',
      },
      { keys: 'G + J', key: 'j', label: 'Job Cards & Production', href: '/manufacturing/job-cards' },
      { keys: 'G + S', key: 's', label: 'Scrap Management', href: '/scrap' },
      { keys: 'G + F', key: 'f', label: 'Offers & Discounts', href: '/admin/offers' },
      { keys: 'G + L', key: 'l', label: 'Dealers', href: '/dealers' },
      { keys: 'G + R', key: 'r', label: 'Reports & Exports', href: '/reports' },
      { keys: 'G + N', key: 'n', label: 'Notifications', href: '/notifications' },
    ];
    return candidates.filter((c) => allowedHrefs.has(c.href));
  }, [user, allowedHrefs]);

  useEffect(() => {
    apiRequest<{ businessName?: string; businessLogo?: string | null }>('/settings/branding', {
      skipAuthRefresh: true,
    })
      .then((b) => {
        if (b) {
          setBranding({
            businessName: b.businessName || 'Saraswati Agro Industries',
            businessLogo: b.businessLogo || null,
          });
        }
      })
      .catch(() => {});

    const onBrandingUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) {
        setBranding({
          businessName: detail.businessName || 'Saraswati Agro Industries',
          businessLogo: detail.businessLogo || null,
        });
      }
    };
    window.addEventListener('branding-updated', onBrandingUpdated);
    return () => window.removeEventListener('branding-updated', onBrandingUpdated);
  }, []);

  useEffect(() => {
    if (!user) return;
    const fetchUnread = () => {
      apiRequest<{ unreadCount: number }>('/notifications?limit=1')
        .then((r) => setUnreadCount(r.unreadCount || 0))
        .catch(() => {});
    };
    fetchUnread();
    const timer = window.setInterval(fetchUnread, 45000);
    return () => window.clearInterval(timer);
  }, [user]);

  // Admin-only live pop-up when a dealer updates their profile (no Notification entry created)
  useEffect(() => {
    if (!user || !can(PERMISSIONS.DEALERS_WRITE)) return;

    const STORAGE_KEY = 'erp_seen_dealer_profile_updates';
    const getSeen = (): string[] => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : [];
      } catch {
        return [];
      }
    };

    const checkUpdates = () => {
      apiRequest<Array<{ id: string; dealerCode: string; businessName: string; updatedAt: string }>>(
        '/dealers/profile-updates/recent',
      )
        .then((list) => {
          if (!Array.isArray(list) || list.length === 0) return;
          const seen = new Set(getSeen());
          const latestUnseen = list.find((ev) => !seen.has(ev.id));
          if (latestUnseen) {
            setProfilePopup(latestUnseen);
            window.dispatchEvent(new CustomEvent('dealer-profile-updated'));
          }
        })
        .catch(() => {});
    };

    checkUpdates();
    const timer = window.setInterval(checkUpdates, 30000);
    return () => window.clearInterval(timer);
  }, [user, can]);

  // Background warm-up of top sections for the active portal so switching tabs is O(1) instant
  useEffect(() => {
    if (!user) return;
    const primaryRole = user.roles[0];
    const timer = window.setTimeout(() => {
      if (primaryRole === ROLES.DEALER) {
        prefetchRouteData('/dealer/place-order', primaryRole, user.dealer?.id);
        prefetchRouteData('/dealer/orders', primaryRole, user.dealer?.id);
        prefetchRouteData('/dealer/invoices', primaryRole, user.dealer?.id);
        prefetchRouteData('/dealer/payments', primaryRole, user.dealer?.id);
        prefetchRouteData('/dealer/ledger', primaryRole, user.dealer?.id);
        prefetchRouteData('/dealer/profile', primaryRole, user.dealer?.id);
      } else if (primaryRole === ROLES.ACCOUNTANT) {
        prefetchRouteData('/dealers', primaryRole);
        prefetchRouteData('/finance/payments', primaryRole);
        prefetchRouteData('/finance/invoices', primaryRole);
        prefetchRouteData('/finance/expenses', primaryRole);
        prefetchRouteData('/finance/ledger', primaryRole);
      } else if (primaryRole === ROLES.INVENTORY_MANAGER) {
        prefetchRouteData('/inventory', primaryRole);
        prefetchRouteData('/items/finished-goods', primaryRole);
        prefetchRouteData('/items/raw-materials', primaryRole);
        prefetchRouteData('/manufacturing/job-cards', primaryRole);
        prefetchRouteData('/scrap', primaryRole);
        prefetchRouteData('/purchases', primaryRole);
      } else {
        // Admin / Super Admin
        prefetchRouteData('/orders', primaryRole);
        prefetchRouteData('/dealers', primaryRole);
        prefetchRouteData('/items', primaryRole);
        prefetchRouteData('/inventory', primaryRole);
        prefetchRouteData('/finance/payments', primaryRole);
        prefetchRouteData('/finance/invoices', primaryRole);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [user]);

  const dismissProfilePopup = (goToDealers = false) => {
    if (profilePopup) {
      try {
        const STORAGE_KEY = 'erp_seen_dealer_profile_updates';
        const raw = window.localStorage.getItem(STORAGE_KEY);
        const arr: string[] = raw ? JSON.parse(raw) : [];
        if (!arr.includes(profilePopup.id)) {
          arr.push(profilePopup.id);
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(arr.slice(-50)));
        }
      } catch {
        // ignore storage errors
      }
    }
    setProfilePopup(null);
    if (goToDealers) {
      router.push('/dealers');
    }
  };

  // Global Keyboard Shortcuts handler
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Ctrl+K or Cmd+K focuses Global Search from anywhere
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === 'Escape') {
        setShowShortcuts(false);
        setSearchResults(null);
        setMobileOpen(false);
        return;
      }

      if (isEditableElement(e.target)) return;

      // "/" focuses search
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      // "?" (Shift+/) toggles Keyboard Shortcuts modal
      if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }

      const lower = e.key.toLowerCase();

      // Two-key "G then <key>" navigation
      if (gPrefixActive.current) {
        gPrefixActive.current = false;
        if (gPrefixTimer.current) clearTimeout(gPrefixTimer.current);
        const match = shortcutBindings.find((b) => b.key === lower);
        if (match) {
          e.preventDefault();
          router.push(match.href);
        }
        return;
      }

      if (lower === 'g' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        gPrefixActive.current = true;
        if (gPrefixTimer.current) clearTimeout(gPrefixTimer.current);
        gPrefixTimer.current = setTimeout(() => {
          gPrefixActive.current = false;
        }, 1200);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutBindings, router]);

  const handleSearch = async (q: string) => {
    setSearchQuery(q);
    if (q.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    try {
      const res = await apiRequest<{ results: Record<string, any[]> }>(
        `/reports/search?q=${encodeURIComponent(q.trim())}`,
      );
      setSearchResults(res.results);
    } catch {
      setSearchResults(null);
    }
  };

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  if (!user) return null;

  const roleLabel = user.roles[0]?.replace(/_/g, ' ') || 'USER';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-200">
      <div className="flex h-16 items-center justify-between border-b border-slate-800 px-4">
        <Link href="/dashboard" prefetch={true} className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-0.5">
            <img
              src={branding.businessLogo || '/saraswati-agro-logo.jpg'}
              alt={branding.businessName}
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight text-white">{branding.businessName}</p>
            <p className="truncate text-[11px] text-slate-400">ERP Workspace</p>
          </div>
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="no-scrollbar flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item, idx) => {
          const prevSection = idx > 0 ? navItems[idx - 1].section : undefined;
          const showSection = item.section && item.section !== prevSection;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <React.Fragment key={item.href}>
              {showSection && (
                <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {item.section}
                </p>
              )}
              <Link
                href={item.href}
                prefetch={true}
                onMouseEnter={() => prefetchRouteData(item.href, user.roles[0], user.dealer?.id)}
                onFocus={() => prefetchRouteData(item.href, user.roles[0], user.dealer?.id)}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white',
                )}
              >
                <DynamicIcon name={item.icon} className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            </React.Fragment>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <Link
          href="/profile"
          onClick={() => setMobileOpen(false)}
          className="mb-3 flex items-center gap-3 rounded-lg bg-slate-800/70 p-3 transition-colors hover:bg-slate-800"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-700 text-slate-300">
            {user.profilePicture ? (
              <img src={user.profilePicture} alt={user.fullName} className="h-full w-full object-cover" />
            ) : (
              <User className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{user.fullName}</p>
            <p className="truncate text-xs text-slate-400">{user.designation || user.email}</p>
            <div className="mt-1.5">
              <Badge variant="info" className="bg-brand-900/60 text-brand-100 ring-brand-700">
                {roleLabel}
              </Badge>
            </div>
          </div>
        </Link>
        <button
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
        <div className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-slate-400">
          <span>Powered by</span>
          <ShurayaLogoMark className="h-3.5 w-3.5 shrink-0" />
          <span className="font-semibold tracking-wide text-slate-200">
            SHURAYA <span className="text-[#ef4444]">LABS</span>
          </span>
        </div>
      </div>
    </div>
  );

  const flatResultCount = searchResults
    ? Object.values(searchResults).reduce((acc, arr) => acc + arr.length, 0)
    : 0;

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="hidden w-64 shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-hidden">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-72 max-w-[85vw]">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="relative hidden w-80 md:block">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => void handleSearch(e.target.value)}
                onBlur={() => setTimeout(() => setSearchResults(null), 200)}
                placeholder="Search orders, bills, products"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-14 text-xs focus:border-brand-500 focus:bg-white focus:outline-none"
              />
              <kbd className="pointer-events-none absolute right-2 top-1.5 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                Ctrl+K
              </kbd>
              {searchResults && (
                <div className="absolute left-0 top-10 z-50 w-96 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                  {flatResultCount === 0 ? (
                    <p className="text-xs text-slate-500">No matching permitted records found.</p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto text-xs">
                      {Object.entries(searchResults).map(([group, rows]) =>
                        rows.length > 0 ? (
                          <div key={group}>
                            <p className="font-semibold uppercase text-slate-400">{group}</p>
                            {rows.map((r: any) => (
                              <div key={r.id} className="truncate py-1 text-slate-800">
                                {r.businessName || r.orderNumber || r.invoiceNumber || r.jobCardNumber || r.scrapCode || r.name}
                              </div>
                            ))}
                          </div>
                        ) : null,
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setShowShortcuts(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              title="Keyboard Shortcuts"
            >
              <Keyboard className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Shortcuts</span>
            </button>
            <Link href="/notifications" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="Notifications">
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </Link>
            <span className="hidden text-xs text-slate-500 sm:inline">{user.email}</span>
            <Badge variant="success">Live</Badge>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">{children}</main>
      </div>

      {/* Live Admin Pop-up when a Dealer updates their profile (no Notification entry) */}
      {profilePopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Dealer Profile Updated</h3>
                  <p className="text-xs text-slate-500">
                    {new Date(profilePopup.updatedAt).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => dismissProfilePopup(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-4 text-sm text-slate-700">
              <span className="font-semibold text-slate-900">{profilePopup.businessName}</span>
              {profilePopup.dealerCode ? ` (${profilePopup.dealerCode})` : ''} has updated their profile.
              Their latest details are automatically synced in Dealer Management.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => dismissProfilePopup(false)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => dismissProfilePopup(true)}
                className="rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
              >
                View Dealers
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Reference Modal */}
      {showShortcuts && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setShowShortcuts(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Keyboard className="h-5 w-5 text-brand-600" />
                <h3 className="text-base font-bold text-slate-900">Keyboard Shortcuts</h3>
              </div>
              <button
                onClick={() => setShowShortcuts(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  General Actions
                </p>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-700">Focus Global Search</span>
                    <kbd className="rounded border bg-slate-100 px-2 py-0.5 font-mono text-xs">Ctrl + K  or  /</kbd>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-700">Add New Product (on Products screen)</span>
                    <kbd className="rounded border bg-slate-100 px-2 py-0.5 font-mono text-xs">Alt + N</kbd>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-700">Show / Hide Shortcuts</span>
                    <kbd className="rounded border bg-slate-100 px-2 py-0.5 font-mono text-xs">Shift + ?</kbd>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-700">Close Open Modal / Search</span>
                    <kbd className="rounded border bg-slate-100 px-2 py-0.5 font-mono text-xs">Esc</kbd>
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Quick Navigation (Permitted for Your Role)
                </p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {shortcutBindings.map((b) => (
                    <div key={b.href} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                      <span className="text-slate-700">{b.label}</span>
                      <kbd className="rounded border bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                        {b.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
