'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BrandLogo } from './brand-logo';
import { Badge, Button, Select, cn } from '@autonex/ui';
import { StaffRole } from '@autonex/shared';
import {
  BarChart3,
  Building2,
  ChefHat,
  ChevronDown,
  ConciergeBell,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  ReceiptIndianRupee,
  Settings,
  Store,
  UserCircle2,
  Users,
  UtensilsCrossed,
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
    id: 'workspace',
    label: 'Workspace',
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
    id: 'restaurant_operations',
    label: 'Restaurant Operations',
    items: [
      {
        label: 'Dining Floor',
        href: '/dashboard/floor',
        icon: Building2,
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
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.WAITER],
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
    id: 'billing',
    label: 'Billing',
    items: [
      {
        label: 'Billing & Payments',
        href: '/dashboard/billing',
        icon: ReceiptIndianRupee,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER],
      },
    ],
  },
  {
    id: 'menu_management',
    label: 'Menu Management',
    items: [
      {
        label: 'Menu',
        href: '/dashboard/menu',
        icon: UtensilsCrossed,
        roles: [StaffRole.OWNER, StaffRole.MANAGER, StaffRole.CASHIER, StaffRole.KITCHEN],
      },
    ],
  },
  {
    id: 'business_insights',
    label: 'Business Insights',
    items: [
      {
        label: 'Analytics & Reports',
        href: '/dashboard/reports',
        icon: BarChart3,
        roles: ALL_MANAGERS,
      },
    ],
  },
  {
    id: 'management',
    label: 'Management',
    items: [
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
        label: 'Plan & Support',
        href: '/dashboard/plan',
        icon: CreditCard,
        roles: ALL_MANAGERS,
      },
    ],
  },
];

function shouldShowSidebarStatus(status?: string, role?: string | null): boolean {
  if (!status) return false;
  if (
    status === 'PENDING_APPROVAL' ||
    status === 'LOCKED' ||
    status === 'SUSPENDED' ||
    status === 'REJECTED'
  ) {
    return true;
  }
  if ((status === 'GRACE' || status === 'TRIAL') && role === StaffRole.OWNER) {
    return true;
  }
  return false;
}

function formatRoleLabel(role?: string | null): string {
  switch (role) {
    case StaffRole.OWNER:
      return 'Owner';
    case StaffRole.MANAGER:
      return 'Manager';
    case StaffRole.CASHIER:
      return 'Cashier';
    case StaffRole.WAITER:
      return 'Waiter';
    case StaffRole.KITCHEN:
      return 'Kitchen';
    default:
      return role ?? 'Staff';
  }
}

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
  fullWidth?: boolean;
  hideSubscriptionBanner?: boolean;
  onOutletChanged?: (outletId: string) => void;
  children: React.ReactNode;
}

export function DashboardShell({
  title,
  subtitle,
  actions,
  fullWidth = false,
  hideSubscriptionBanner = false,
  onOutletChanged,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [hydrated, setHydrated] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [me, setMe] = useState<UserMeProfileDto | null>(null);
  const [tenant, setTenant] = useState<TenantCurrentDto | null>(null);
  const [outlets, setOutlets] = useState<OutletRecordDto[]>([]);
  const [activeOutletId, setActiveOutletId] = useState<string>('');
  const activeOutletIdRef = useRef<string>('');
  const [switchingOutlet, setSwitchingOutlet] = useState(false);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    workspace: true,
    restaurant_operations: true,
    billing: true,
    menu_management: true,
    business_insights: true,
    management: true,
  });

  useEffect(() => {
    activeOutletIdRef.current = activeOutletId;
  }, [activeOutletId]);

  useEffect(() => {
    setHydrated(true);
    try {
      const saved = localStorage.getItem('autonex_sidebar_groups');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed === 'object' && parsed !== null) {
          setExpandedGroups((prev) => ({ ...prev, ...parsed }));
        }
      }
      const savedCollapse = localStorage.getItem('ordino_sidebar_collapsed');
      if (savedCollapse === '1') {
        setSidebarCollapsed(true);
      }
    } catch {
      // Ignore storage parse error
    }
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ordino_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage write error
      }
      return next;
    });
  };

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

  const userRole = me?.role ?? (hydrated ? getStoredSession('tenant')?.user?.role : undefined);

  const isItemAllowed = (item: NavItem) => {
    if (!userRole) return false;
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

    const initialRole = stored.user?.role;
    const canReadTenant =
      initialRole === StaffRole.OWNER ||
      initialRole === StaffRole.MANAGER ||
      initialRole === StaffRole.CASHIER;
    const canReadOutlets =
      initialRole === StaffRole.OWNER ||
      initialRole === StaffRole.MANAGER ||
      initialRole === StaffRole.CASHIER;

    const [meRes, tenantRes, outletsRes] = await Promise.allSettled([
      getUsersMe(),
      canReadTenant ? getCurrentTenant() : Promise.resolve(null),
      canReadOutlets ? listOutlets() : Promise.resolve([]),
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

    if (tenantRes.status === 'fulfilled' && tenantRes.value) {
      setTenant(tenantRes.value);
    }
    if (outletsRes.status === 'fulfilled' && Array.isArray(outletsRes.value)) {
      const fetchedOutlets = outletsRes.value;
      setOutlets(fetchedOutlets);

      if (fetchedOutlets.length > 0) {
        const currentActive = activeOutletIdRef.current;
        const candidateId =
          currentActive ||
          stored.user.outletId ||
          (meRes.status === 'fulfilled' ? meRes.value.outletId : '') ||
          '';
        const validMatch =
          fetchedOutlets.find((o) => o.id === candidateId && o.isActive) ??
          fetchedOutlets.find((o) => o.id === candidateId) ??
          fetchedOutlets.find((o) => o.isActive) ??
          fetchedOutlets[0];

        if (validMatch && validMatch.id !== currentActive) {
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
      (tenantRes.status === 'fulfilled' && tenantRes.value ? tenantRes.value.status : undefined) ??
      (meRes.status === 'fulfilled' ? meRes.value.tenantStatus : undefined);

    if (liveStatus && stored.user.tenantStatus !== liveStatus) {
      setStoredSession(
        {
          ...stored,
          user: {
            ...stored.user,
            tenantStatus: liveStatus,
          },
          ...(tenantRes.status === 'fulfilled' && tenantRes.value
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

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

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

  const renderNavGroup = (group: NavGroup, compact: boolean) => {
    const visibleItems = group.items.filter(isItemAllowed);
    if (visibleItems.length === 0) return null;

    const isCollapsible = visibleItems.length > 1;
    const isExpanded = compact || !isCollapsible || (expandedGroups[group.id] ?? true);
    const hasActiveItem = visibleItems.some((item) =>
      item.href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(item.href),
    );

    return (
      <div
        key={group.id}
        className={cn(compact ? 'space-y-1' : 'space-y-1')}
        data-testid={`nav-group-${group.id}`}
      >
        {!compact && isCollapsible && (
          <button
            type="button"
            onClick={() => toggleGroup(group.id)}
            aria-expanded={isExpanded}
            className={cn(
              'flex w-full items-center justify-between rounded-md px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] transition-colors',
              hasActiveItem ? 'text-orange-400/90' : 'text-slate-500 hover:text-slate-300',
            )}
          >
            <span className="truncate">{group.label}</span>
            <ChevronDown
              className={cn(
                'h-3 w-3 shrink-0 text-slate-500 transition-transform duration-200',
                !isExpanded && '-rotate-90',
              )}
            />
          </button>
        )}

        {!compact && !isCollapsible && (
          <div className="px-3 pb-0.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
            {group.label}
          </div>
        )}

        {compact && <div className="mx-3 my-1.5 h-px bg-white/[0.07]" />}

        {isExpanded && (
          <div className="space-y-0.5">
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
                  title={compact ? item.label : undefined}
                  aria-label={item.label}
                  data-testid={`nav-item-${group.id}-${item.href.replace('/dashboard', '').replace('/', '') || 'root'}`}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'group relative flex items-center rounded-lg text-[13.5px] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/70',
                    compact ? 'mx-auto h-10 w-10 justify-center' : 'gap-2.5 px-3 py-2',
                    active
                      ? 'bg-orange-500 text-white shadow-sm shadow-orange-950/30 font-semibold'
                      : 'text-slate-300 hover:bg-white/[0.06] hover:text-white',
                  )}
                >
                  <Icon
                    className={cn(
                      'h-[18px] w-[18px] shrink-0 transition-colors',
                      active ? 'text-white' : 'text-slate-400 group-hover:text-slate-200',
                    )}
                  />
                  {!compact && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const effectiveRole = me?.role ?? userRole ?? null;
  const effectiveStatus = tenant?.status ?? me?.tenantStatus;
  const restaurantName = tenant?.name ?? 'Restaurant Workspace';
  const restaurantInitial = restaurantName.trim().charAt(0).toUpperCase() || 'O';
  const showStatusBadge = shouldShowSidebarStatus(effectiveStatus, effectiveRole);

  const renderSidebar = (compact: boolean) => (
    <div className="flex h-full flex-col bg-[#0E1525] text-slate-200">
      {/* Brand Header */}
      <div
        className={cn(
          'flex items-center border-b border-white/[0.08]',
          compact
            ? 'flex-col gap-2.5 px-2 py-3.5'
            : 'min-h-[76px] justify-between gap-2 bg-[#121923] px-3.5 py-2',
        )}
      >
        <Link
          href="/dashboard"
          className={cn(
            'flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/70 rounded-md',
            compact ? 'justify-center' : 'min-w-0 flex-1',
          )}
          title="ORDINO — Restaurant OS"
          data-testid="sidebar-brand-link"
        >
          {compact ? (
            <BrandLogo
              variant="icon-only"
              className="h-9 w-auto max-w-[52px] rounded-md object-contain"
              alt="ORDINO"
            />
          ) : (
            <BrandLogo
              variant="sidebar-dark"
              className="h-[72px] w-auto max-w-[196px] object-contain [clip-path:inset(2px)]"
              alt="ORDINO — Powered by AutoNex Technologies"
            />
          )}
        </Link>

        <button
          type="button"
          onClick={toggleSidebarCollapsed}
          className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-white lg:inline-flex"
          title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          data-testid="sidebar-collapse-toggle"
        >
          {compact ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>

        {!compact && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-white lg:hidden"
            aria-label="Close navigation"
            data-testid="mobile-drawer-close"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Compact Restaurant Identity & User Profile */}
      {compact ? (
        <div className="flex justify-center border-b border-white/[0.07] py-3">
          <div
            title={`${restaurantName} · ${me?.name ?? 'Team Member'} (${formatRoleLabel(effectiveRole)})`}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.08] text-xs font-bold text-orange-400 select-none"
          >
            {restaurantInitial}
          </div>
        </div>
      ) : (
        <div className="border-b border-white/[0.07] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-xs font-bold text-orange-400 select-none">
              {restaurantInitial}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p
                  data-testid="sidebar-restaurant-name"
                  className="truncate text-[13px] font-semibold text-white leading-tight"
                >
                  {restaurantName}
                </p>
                {showStatusBadge && (
                  <Badge
                    data-testid="sidebar-tenant-status"
                    variant={statusVariant(effectiveStatus)}
                    className="shrink-0 px-1.5 py-0 text-[9px] font-bold uppercase tracking-wide"
                  >
                    {statusDisplayLabel(effectiveStatus)}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 truncate text-[11px] text-slate-400 leading-tight">
                {me?.name ?? 'Team Member'} · {formatRoleLabel(effectiveRole)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Navigation Groups */}
      <nav
        aria-label="Primary Sidebar"
        className={cn(
          'flex-1 overflow-y-auto py-3',
          compact ? 'space-y-1 px-1.5' : 'space-y-4 px-2.5',
        )}
      >
        {!hydrated && !me ? (
          <div className="space-y-2 px-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-8 animate-pulse rounded-lg bg-white/[0.06]" />
            ))}
          </div>
        ) : (
          NAV_GROUPS.map((group) => renderNavGroup(group, compact))
        )}
      </nav>

      {/* Fixed Bottom Sign Out */}
      <div className="border-t border-white/[0.07] p-2.5">
        <Button
          type="button"
          variant="ghost"
          data-testid="logout-button"
          onClick={handleLogout}
          title={compact ? 'Sign Out' : undefined}
          className={cn(
            'w-full rounded-lg text-[13.5px] font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white',
            compact ? 'h-10 justify-center px-0' : 'h-9 justify-start gap-2.5 px-3',
          )}
        >
          <LogOut className="h-4 w-4 shrink-0 text-slate-400" />
          {!compact && <span>Sign Out</span>}
        </Button>
      </div>
    </div>
  );

  const containerWidthClass = fullWidth ? 'max-w-[1480px]' : 'max-w-7xl';

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Desktop Collapsible Sidebar */}
      <aside
        data-testid="desktop-sidebar"
        data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden border-r border-slate-800/80 bg-[#0E1525] transition-all duration-200 lg:block',
          sidebarCollapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        {renderSidebar(sidebarCollapsed)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" data-testid="mobile-sidebar-drawer">
          <div
            data-testid="mobile-sidebar-backdrop"
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-slate-800/80 bg-[#0E1525] shadow-2xl">
            {renderSidebar(false)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={cn(
          'flex min-h-screen flex-col transition-all duration-200',
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64',
        )}
      >
        <header className="sticky top-0 z-20 border-b border-border/80 bg-card/95 backdrop-blur-sm">
          <div
            className={cn(
              'mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-3 sm:px-6',
              containerWidthClass,
            )}
          >
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground transition hover:bg-secondary lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <Link href="/dashboard" className="shrink-0 lg:hidden" aria-label="ORDINO Home">
                <BrandLogo variant="icon-only" className="h-7 w-auto object-contain" alt="ORDINO" />
              </Link>
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold tracking-tight text-foreground sm:text-xl">
                  {title}
                </h1>
                {subtitle && (
                  <p className="hidden truncate text-xs text-muted-foreground sm:block">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              <SyncStatusBadge outletId={activeOutletId} />
              {outlets.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="hidden text-xs font-medium text-muted-foreground xl:inline">
                    Outlet:
                  </span>
                  <Select
                    data-testid="outlet-selector"
                    aria-label="Active outlet selector"
                    value={activeOutletId || outlets[0]?.id || ''}
                    disabled={switchingOutlet}
                    onChange={(e) => void handleOutletChange(e.target.value)}
                    className="h-9 min-w-[140px] max-w-[200px] text-xs font-medium sm:min-w-[175px]"
                  >
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} {o.isActive ? '' : '(Inactive)'}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              {me && (
                <div className="hidden items-center gap-1.5 rounded-lg border border-border bg-secondary/50 px-2.5 py-1.5 text-xs xl:flex">
                  <UserCircle2 className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="max-w-[120px] truncate font-medium text-foreground">
                    {me.name}
                  </span>
                  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                    {me.role}
                  </span>
                </div>
              )}
              {actions}
            </div>
          </div>
        </header>

        <main
          className={cn('mx-auto w-full flex-1 px-4 py-5 sm:px-6 sm:py-6', containerWidthClass)}
        >
          <OfflineBanner outletId={activeOutletId} />
          {!hideSubscriptionBanner && <SubscriptionBanner />}
          {children}
        </main>
      </div>
    </div>
  );
}
