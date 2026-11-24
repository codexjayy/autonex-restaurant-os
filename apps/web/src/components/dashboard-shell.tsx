'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BrandLogo } from './brand-logo';
import { Badge, Button, Select, Separator, cn } from '@autonex/ui';
import { StaffRole } from '@autonex/shared';
import {
  BarChart3,
  Boxes,
  Building2,
  CalendarDays,
  ChefHat,
  ChevronDown,
  ConciergeBell,
  CreditCard,
  Globe,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Network,
  Printer,
  QrCode,
  ReceiptIndianRupee,
  ScrollText,
  Settings,
  ShieldCheck,
  Store,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import { SubscriptionBanner } from '@/components/subscription-banner';
import { OfflineBanner, SyncStatusBadge } from '@/features/offline';
import {
  broadcastWorkspaceSync,
  clearStoredSession,
  ensureFreshAccessToken,
  getCurrentTenant,
  getStoredSession,
  getUsersMe,
  listOutlets,
  logoutSession,
  OutletRecordDto,
  setStoredSession,
  subscribeRealtimeStream,
  subscribeWorkspaceSync,
  switchOutlet,
  TenantCurrentDto,
  UserMeProfileDto,
} from '@/lib/api-client';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: StaffRole[];
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const ALL_MANAGERS: StaffRole[] = [StaffRole.OWNER, StaffRole.MANAGER];

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      {
        label: 'Overview',
        href: '/dashboard',
        icon: LayoutDashboard,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER],
      },
    ],
  },
  {
    id: 'restaurant_floor',
    label: 'Restaurant Floor',
    items: [
      {
        label: 'Dining Floor',
        href: '/dashboard/floor',
        icon: Building2,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER],
      },
      {
        label: 'Reservations & Waitlist',
        href: '/dashboard/reservations',
        icon: CalendarDays,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER],
      },
      {
        label: 'Tables & QR',
        href: '/dashboard/tables',
        icon: QrCode,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER],
      },
      {
        label: 'Waiter Station',
        href: '/dashboard/waiter',
        icon: ConciergeBell,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.WAITER],
      },
      {
        label: 'Quick Order',
        href: '/dashboard/staff-order',
        icon: UtensilsCrossed,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.WAITER],
      },
      {
        label: 'Kitchen KDS',
        href: '/dashboard/kds',
        icon: ChefHat,
        roles: [
          StaffRole.OWNER,
          StaffRole.MANAGER,
          StaffRole.CASHIER,
          StaffRole.WAITER,
          StaffRole.KITCHEN,
        ],
      },
    ],
  },
  {
    id: 'orders_billing',
    label: 'Orders & Billing',
    items: [
      {
        label: 'Billing & Payments',
        href: '/dashboard/billing',
        icon: ReceiptIndianRupee,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER],
      },
      {
        label: 'Cash Drawer',
        href: '/dashboard/drawer',
        icon: Wallet,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER],
      },
    ],
  },
  {
    id: 'menu_inventory',
    label: 'Menu & Inventory',
    items: [
      {
        label: 'Menu Editor',
        href: '/dashboard/menu',
        icon: UtensilsCrossed,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER],
      },
      {
        label: 'Inventory & Stock',
        href: '/dashboard/inventory',
        icon: Boxes,
        roles: ALL_MANAGERS,
      },
      {
        label: 'Recipes & Costing',
        href: '/dashboard/recipes',
        icon: ScrollText,
        roles: ALL_MANAGERS,
      },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    items: [
      {
        label: 'Analytics & Reports',
        href: '/dashboard/reports',
        icon: BarChart3,
        roles: ALL_MANAGERS,
      },
      {
        label: 'Customers & Loyalty',
        href: '/dashboard/customers',
        icon: HeartHandshake,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER],
      },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    items: [
      {
        label: 'Multi-Store & Central Kitchen',
        href: '/dashboard/multistore',
        icon: Network,
        roles: ALL_MANAGERS,
      },
      {
        label: 'Outlets',
        href: '/dashboard/outlets',
        icon: Store,
        roles: ALL_MANAGERS,
      },
      {
        label: 'Team & Roles',
        href: '/dashboard/team',
        icon: Users,
        roles: ALL_MANAGERS,
      },
      {
        label: 'Settings',
        href: '/dashboard/settings',
        icon: Settings,
        roles: ALL_MANAGERS,
      },
      {
        label: 'Printers & Hardware',
        href: '/dashboard/settings/printers',
        icon: Printer,
        roles: ALL_MANAGERS,
      },
      {
        label: 'Sales Channels',
        href: '/dashboard/settings/channels',
        icon: Globe,
        roles: ALL_MANAGERS,
      },
      {
        label: 'Communication & WhatsApp',
        href: '/dashboard/settings/communication',
        icon: MessageSquare,
        roles: ALL_MANAGERS,
      },
      {
        label: 'Plan & Support',
        href: '/dashboard/plan',
        icon: CreditCard,
        roles: ALL_MANAGERS,
      },
    ],
  },
];

function statusVariant(status?: string) {
  switch (status) {
    case 'ACTIVE':
    case 'TRIAL':
      return 'success' as const;
    case 'PENDING_APPROVAL':
    case 'GRACE':
      return 'warning' as const;
    case 'LOCKED':
    case 'SUSPENDED':
    case 'REJECTED':
      return 'destructive' as const;
    default:
      return 'secondary' as const;
  }
}

function statusDisplayLabel(status?: string) {
  switch (status) {
    case 'ACTIVE':
      return 'APPROVED';
    case 'TRIAL':
      return 'APPROVED (TRIAL)';
    case 'PENDING_APPROVAL':
      return 'PENDING_APPROVAL';
    case 'REJECTED':
      return 'REJECTED';
    case 'SUSPENDED':
      return 'SUSPENDED';
    default:
      return status ?? 'LOADING';
  }
}

export interface DashboardShellProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  onOutletChanged?: (outletId: string) => void;
  children: React.ReactNode;
}

export function DashboardShell({
  title,
  subtitle,
  actions,
  onOutletChanged,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [me, setMe] = useState<UserMeProfileDto | null>(null);
  const [tenant, setTenant] = useState<TenantCurrentDto | null>(null);
  const [outlets, setOutlets] = useState<OutletRecordDto[]>([]);
  const [activeOutletId, setActiveOutletId] = useState<string>('');
  const [switchingOutlet, setSwitchingOutlet] = useState(false);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    overview: true,
    restaurant_floor: true,
    orders_billing: true,
    menu_inventory: true,
    reports: true,
    settings: true,
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem('autonex_sidebar_groups');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed === 'object' && parsed !== null) {
          setExpandedGroups((prev) => ({ ...prev, ...parsed }));
        }
      }
    } catch {
      // Ignore storage parse error
    }
  }, []);

  useEffect(() => {
    for (const group of NAV_GROUPS) {
      const hasActive = group.items.some((item) =>
        item.href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(item.href),
      );
      if (hasActive) {
        setExpandedGroups((prev) => {
          if (prev[group.id]) return prev;
          const next = { ...prev, [group.id]: true };
          try {
            localStorage.setItem('autonex_sidebar_groups', JSON.stringify(next));
          } catch {
            // ignore storage write error
          }
          return next;
        });
        break;
      }
    }
  }, [pathname]);

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        localStorage.setItem('autonex_sidebar_groups', JSON.stringify(next));
      } catch {
        // ignore storage write error
      }
      return next;
    });
  };

  const userRole = me?.role ?? getStoredSession('tenant')?.user?.role;

  const isItemAllowed = (item: NavItem) => {
    if (!userRole) return true;
    if (!item.roles || item.roles.length === 0) return true;
    return item.roles.includes(userRole as StaffRole);
  };

  const loadWorkspaceContext = useCallback(async () => {
    let stored = getStoredSession('tenant');
    if (!stored?.accessToken) {
      const refreshed = await ensureFreshAccessToken('tenant');
      if (!refreshed) {
        router.replace('/login');
        return;
      }
      stored = getStoredSession('tenant');
    }

    if (!stored?.accessToken || !stored.user?.tenantId || stored.user?.isSuperAdmin) {
      clearStoredSession('tenant');
      router.replace('/login');
      return;
    }

    if (stored.user.outletId) {
      setActiveOutletId(stored.user.outletId);
    }

    const [meRes, tenantRes, outletsRes] = await Promise.allSettled([
      getUsersMe(),
      getCurrentTenant(),
      listOutlets(),
    ]);

    if (meRes.status === 'fulfilled') {
      setMe(meRes.value);
      if (meRes.value.outletId) {
        setActiveOutletId(meRes.value.outletId);
      }
    } else if (
      meRes.reason &&
      typeof meRes.reason === 'object' &&
      'status' in meRes.reason &&
      ((meRes.reason as { status: number }).status === 401 ||
        ((meRes.reason as { status: number; code?: string }).status === 403 &&
          (meRes.reason as { code?: string }).code === 'TENANT_REJECTED'))
    ) {
      clearStoredSession('tenant');
      router.replace('/login');
      return;
    } else if (
      meRes.reason &&
      typeof meRes.reason === 'object' &&
      'code' in meRes.reason &&
      (meRes.reason as { code?: string }).code === 'TENANT_SUSPENDED'
    ) {
      setTenant((prev) => (prev ? { ...prev, status: 'SUSPENDED' as typeof prev.status } : prev));
      setMe((prev) => (prev ? { ...prev, tenantStatus: 'SUSPENDED' } : prev));
    }

    if (tenantRes.status === 'fulfilled') {
      setTenant(tenantRes.value);
    }
    if (outletsRes.status === 'fulfilled') {
      const fetchedOutlets = outletsRes.value;
      setOutlets(fetchedOutlets);

      if (fetchedOutlets.length > 0) {
        const candidateId =
          activeOutletId ||
          stored.user.outletId ||
          (meRes.status === 'fulfilled' ? meRes.value.outletId : '') ||
          '';
        const validMatch =
          fetchedOutlets.find((o) => o.id === candidateId && o.isActive) ??
          fetchedOutlets.find((o) => o.id === candidateId) ??
          fetchedOutlets.find((o) => o.isActive) ??
          fetchedOutlets[0];

        if (validMatch && validMatch.id !== activeOutletId) {
          setActiveOutletId(validMatch.id);
        }

        if (validMatch && stored.user.outletId !== validMatch.id) {
          stored = {
            ...stored,
            user: {
              ...stored.user,
              outletId: validMatch.id,
            },
            outlet: {
              id: validMatch.id,
              name: validMatch.name,
              timezone: validMatch.timezone,
            },
          };
          setStoredSession(stored, 'tenant');
        }
      }
    }

    const liveStatus =
      (tenantRes.status === 'fulfilled' ? tenantRes.value.status : undefined) ??
      (meRes.status === 'fulfilled' ? meRes.value.tenantStatus : undefined);

    if (liveStatus && stored.user.tenantStatus !== liveStatus) {
      setStoredSession(
        {
          ...stored,
          user: {
            ...stored.user,
            tenantStatus: liveStatus,
          },
          ...(tenantRes.status === 'fulfilled'
            ? {
                tenant: {
                  id: tenantRes.value.id,
                  name: tenantRes.value.name,
                  slug: tenantRes.value.slug,
                  status: tenantRes.value.status,
                },
              }
            : stored.tenant
              ? { tenant: { ...stored.tenant, status: liveStatus as typeof stored.tenant.status } }
              : {}),
        },
        'tenant',
      );
      if (liveStatus !== 'SUSPENDED' && liveStatus !== 'REJECTED') {
        void ensureFreshAccessToken('tenant');
      }
    }
  }, [router]);

  useEffect(() => {
    void loadWorkspaceContext();
    const unsubSync = subscribeWorkspaceSync(() => {
      void loadWorkspaceContext();
    });
    const unsubSse = subscribeRealtimeStream('tenant', (evt) => {
      if (
        evt.type === 'restaurant.approved' ||
        evt.type === 'restaurant.reactivated' ||
        evt.type === 'subscription.updated' ||
        evt.type === 'trial.updated' ||
        evt.type === 'outlet.created' ||
        evt.type === 'outlet.updated'
      ) {
        void ensureFreshAccessToken('tenant').finally(() => {
          broadcastWorkspaceSync();
        });
      } else if (evt.type === 'restaurant.suspended' || evt.type === 'restaurant.rejected') {
        const nextStatus = evt.type === 'restaurant.rejected' ? 'REJECTED' : 'SUSPENDED';
        const currentStored = getStoredSession('tenant');
        if (currentStored) {
          const updatedSession = {
            ...currentStored,
            user: {
              ...currentStored.user,
              tenantStatus: nextStatus,
            },
            ...(currentStored.tenant
              ? {
                  tenant: {
                    ...currentStored.tenant,
                    status: nextStatus as typeof currentStored.tenant.status,
                  },
                }
              : {}),
          };
          setStoredSession(updatedSession, 'tenant');
          setTenant((prev) =>
            prev ? { ...prev, status: nextStatus as typeof prev.status } : prev,
          );
          setMe((prev) => (prev ? { ...prev, tenantStatus: nextStatus } : prev));
        }
        broadcastWorkspaceSync();
      } else {
        broadcastWorkspaceSync();
      }
    });
    return () => {
      unsubSync();
      unsubSse();
    };
  }, [loadWorkspaceContext]);

  useEffect(() => {
    const status = tenant?.status ?? me?.tenantStatus;
    const intervalMs = status === 'PENDING_APPROVAL' ? 6000 : 30000;
    const timer = window.setInterval(() => {
      void loadWorkspaceContext();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [tenant?.status, me?.tenantStatus, loadWorkspaceContext]);

  const handleOutletChange = async (nextOutletId: string) => {
    if (!nextOutletId || nextOutletId === activeOutletId) return;
    setSwitchingOutlet(true);
    try {
      await switchOutlet(nextOutletId);
      setActiveOutletId(nextOutletId);
      onOutletChanged?.(nextOutletId);
      broadcastWorkspaceSync();
      router.refresh();
    } catch (err) {
      console.error('Failed to switch outlet:', err);
    } finally {
      setSwitchingOutlet(false);
    }
  };

  const handleLogout = async () => {
    await logoutSession('tenant');
    router.replace('/login');
  };

  const renderNavGroup = (group: NavGroup) => {
    const visibleItems = group.items.filter(isItemAllowed);
    if (visibleItems.length === 0) return null;

    const isExpanded = expandedGroups[group.id] ?? true;
    const hasActiveItem = visibleItems.some((item) =>
      item.href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(item.href),
    );

    return (
      <div key={group.id} className="space-y-1" data-testid={`nav-group-${group.id}`}>
        <button
          type="button"
          onClick={() => toggleGroup(group.id)}
          aria-expanded={isExpanded}
          className={cn(
            'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider transition-colors',
            hasActiveItem
              ? 'text-primary font-bold'
              : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
          )}
        >
          <span className="truncate">{group.label}</span>
          <ChevronDown
            className={cn(
              'h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200',
              !isExpanded && '-rotate-90',
            )}
          />
        </button>

        {isExpanded && (
          <div className="space-y-0.5 pt-0.5">
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === '/dashboard'
                  ? pathname === '/dashboard'
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-testid={`nav-item-${group.id}-${item.href.replace('/dashboard', '').replace('/', '') || 'root'}`}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground shadow-xs font-semibold'
                      : 'text-foreground/80 hover:bg-secondary hover:text-foreground',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-card">
      <div className="flex items-center justify-between px-4 py-4">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <BrandLogo
            variant="sidebar-light"
            className="h-9 w-auto max-w-[130px] object-contain dark:hidden"
            alt="ORDINO — Powered by AutoNex Technologies"
          />
          <BrandLogo
            variant="sidebar-dark"
            className="hidden h-9 w-auto max-w-[130px] object-contain dark:block"
            alt="ORDINO — Powered by AutoNex Technologies"
          />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1 text-muted-foreground hover:bg-secondary lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-4 pb-3">
        <div className="rounded-xl border border-border bg-secondary/40 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p
                data-testid="sidebar-restaurant-name"
                className="truncate text-sm font-semibold text-foreground"
              >
                {tenant?.name ?? 'Restaurant Workspace'}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {me?.name ?? 'Team Member'} • {me?.role ?? 'STAFF'}
              </p>
            </div>
            <Badge
              data-testid="sidebar-tenant-status"
              variant={statusVariant(tenant?.status ?? me?.tenantStatus)}
            >
              {statusDisplayLabel(tenant?.status ?? me?.tenantStatus)}
            </Badge>
          </div>
        </div>
      </div>

      <Separator />

      <nav className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {NAV_GROUPS.map((group) => renderNavGroup(group))}
        {me?.isSuperAdmin && (
          <div className="space-y-1 pt-2 border-t border-border/50">
            <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Platform
            </p>
            <Link
              href="/super-admin"
              className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm font-medium text-foreground/80 hover:bg-secondary"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Super Admin</span>
            </Link>
          </div>
        )}
      </nav>

      <Separator />

      <div className="p-3">
        <Button
          type="button"
          variant="outline"
          data-testid="logout-button"
          onClick={handleLogout}
          className="w-full justify-start gap-2"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border bg-card lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-foreground/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 border-r border-border bg-card shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-border bg-card/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-border p-2 text-foreground hover:bg-secondary lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <BrandLogo
                variant="icon-only"
                className="h-7 w-auto object-contain lg:hidden"
                alt="ORDINO"
              />
              <div>
                <h1 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
                  {title}
                </h1>
                {subtitle && <p className="text-xs text-muted-foreground sm:text-sm">{subtitle}</p>}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <SyncStatusBadge outletId={activeOutletId} />
              {outlets.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
                    Outlet:
                  </span>
                  <Select
                    data-testid="outlet-selector"
                    aria-label="Active outlet selector"
                    value={activeOutletId || outlets[0]?.id || ''}
                    disabled={switchingOutlet}
                    onChange={(e) => void handleOutletChange(e.target.value)}
                    className="h-9 min-w-[180px] text-xs font-medium"
                  >
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} {o.isActive ? '' : '(Inactive)'}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              {actions}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          <OfflineBanner outletId={activeOutletId} />
          <SubscriptionBanner />
          {children}
        </main>
      </div>
    </div>
  );
}
