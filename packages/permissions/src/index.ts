import { ActorRole, RoleDefinitionDto, StaffRole, SYSTEM_ROLE_SUPER_ADMIN } from '@autonex/types';

export const Permissions = {
  TENANT_READ: 'tenant:read',
  TENANT_UPDATE: 'tenant:update',
  OUTLET_CREATE: 'outlet:create',
  OUTLET_READ: 'outlet:read',
  OUTLET_UPDATE: 'outlet:update',
  USER_READ: 'user:read',
  STAFF_READ: 'staff:read',
  STAFF_MANAGE: 'staff:manage',
  INVITATION_MANAGE: 'invitation:manage',
  ROLE_READ: 'role:read',
  SESSION_MANAGE: 'session:manage',
  MENU_READ: 'menu:read',
  MENU_WRITE: 'menu:write',
  TABLE_READ: 'table:read',
  TABLE_WRITE: 'table:write',
  ORDER_CREATE: 'order:create',
  ORDER_READ: 'order:read',
  KITCHEN_UPDATE: 'kitchen:update',
  BILLING_MANAGE: 'billing:manage',
  PAYMENT_MANAGE: 'payment:manage',
  DRAWER_READ: 'drawer:read',
  DRAWER_MANAGE: 'drawer:manage',
  INVENTORY_READ: 'inventory:read',
  INVENTORY_MANAGE: 'inventory:manage',
  INVENTORY_TRANSFER: 'inventory:transfer',
  RECIPE_READ: 'recipes:read',
  RECIPE_MANAGE: 'recipes:manage',
  RECIPE_COST_READ: 'recipes:cost:read',
  CUSTOMER_READ: 'customer:read',
  CUSTOMER_MANAGE: 'customer:manage',
  LOYALTY_READ: 'loyalty:read',
  LOYALTY_MANAGE: 'loyalty:manage',
  FEEDBACK_READ: 'feedback:read',
  REPORTS_READ: 'reports:read',
  REPORTS_EXPORT: 'reports:export',
  ADMIN_PLATFORM: 'admin:platform',
  APPROVAL_MANAGE: 'approval:manage',
  WASTE_MANAGE: 'waste:manage',
  TABLE_OPERATIONS: 'table:operations',
  PRINTER_READ: 'printers:read',
  PRINTER_MANAGE: 'printers:manage',
  DRAWER_KICK: 'drawer:kick',

  // Phase 4: Channels & Aggregators
  CHANNEL_READ: 'channels:read',
  CHANNEL_MANAGE: 'channels:manage',

  // Phase 4B: Customer Communication & WhatsApp
  COMMUNICATION_READ: 'communication:read',
  COMMUNICATION_SEND: 'communication:send',
  COMMUNICATION_MANAGE: 'communication:manage',
} as const;

export type Permission = (typeof Permissions)[keyof typeof Permissions];

export const PERMISSION_CATALOG: Array<{
  code: Permission;
  name: string;
  module: string;
  description: string;
}> = [
  {
    code: Permissions.TENANT_READ,
    name: 'View Restaurant',
    module: 'tenancy',
    description: 'View restaurant tenant details and settings',
  },
  {
    code: Permissions.TENANT_UPDATE,
    name: 'Update Restaurant',
    module: 'tenancy',
    description: 'Update restaurant profile and tenant settings',
  },
  {
    code: Permissions.OUTLET_CREATE,
    name: 'Create Outlet',
    module: 'outlets',
    description: 'Create new restaurant outlets or branches',
  },
  {
    code: Permissions.OUTLET_READ,
    name: 'View Outlets',
    module: 'outlets',
    description: 'List and inspect outlet configurations',
  },
  {
    code: Permissions.OUTLET_UPDATE,
    name: 'Update Outlets',
    module: 'outlets',
    description: 'Modify outlet profile, GST, and service settings',
  },
  {
    code: Permissions.USER_READ,
    name: 'View Profile',
    module: 'users',
    description: 'View own user profile and active memberships',
  },
  {
    code: Permissions.STAFF_READ,
    name: 'View Staff',
    module: 'staff',
    description: 'List outlet staff memberships',
  },
  {
    code: Permissions.STAFF_MANAGE,
    name: 'Manage Staff',
    module: 'staff',
    description: 'Create, update, and deactivate staff accounts',
  },
  {
    code: Permissions.INVITATION_MANAGE,
    name: 'Manage Invitations',
    module: 'staff',
    description: 'Create and revoke staff invitations',
  },
  {
    code: Permissions.ROLE_READ,
    name: 'View Roles',
    module: 'rbac',
    description: 'Inspect available roles and permission matrix',
  },
  {
    code: Permissions.SESSION_MANAGE,
    name: 'Manage Auth Sessions',
    module: 'auth',
    description: 'Inspect and revoke active login sessions',
  },
  {
    code: Permissions.MENU_READ,
    name: 'View Menu',
    module: 'menus',
    description: 'Browse categories and menu items',
  },
  {
    code: Permissions.MENU_WRITE,
    name: 'Edit Menu',
    module: 'menus',
    description: 'Create and modify categories, items, and stock',
  },
  {
    code: Permissions.TABLE_READ,
    name: 'View Tables',
    module: 'tables',
    description: 'View dining floor tables and QR status',
  },
  {
    code: Permissions.TABLE_WRITE,
    name: 'Manage Tables & QR',
    module: 'tables',
    description: 'Create tables and generate/rotate QR codes',
  },
  {
    code: Permissions.ORDER_CREATE,
    name: 'Place Orders',
    module: 'ordering',
    description: 'Submit and modify customer or staff orders',
  },
  {
    code: Permissions.ORDER_READ,
    name: 'View Orders',
    module: 'ordering',
    description: 'View table session orders',
  },
  {
    code: Permissions.KITCHEN_UPDATE,
    name: 'Update Kitchen Tickets',
    module: 'kitchen',
    description: 'Acknowledge and advance KDS ticket states',
  },
  {
    code: Permissions.BILLING_MANAGE,
    name: 'Manage Bills',
    module: 'billing',
    description: 'Generate consolidated bills and discounts',
  },
  {
    code: Permissions.PAYMENT_MANAGE,
    name: 'Record Payments',
    module: 'payments',
    description: 'Process cash/card/UPI settlements and refunds',
  },
  {
    code: Permissions.DRAWER_READ,
    name: 'View Cash Drawer',
    module: 'drawer',
    description: 'View drawer session status, cash movements, and Z-reports',
  },
  {
    code: Permissions.DRAWER_MANAGE,
    name: 'Manage Cash Drawer',
    module: 'drawer',
    description: 'Open/close drawer sessions, perform float additions, payouts, and cash drops',
  },
  {
    code: Permissions.INVENTORY_READ,
    name: 'View Inventory',
    module: 'inventory',
    description: 'View stock levels, valuation, ingredients, and movement history',
  },
  {
    code: Permissions.INVENTORY_MANAGE,
    name: 'Manage Inventory',
    module: 'inventory',
    description: 'Add stock, adjust physical counts, record wastage, and manage ingredients',
  },
  {
    code: Permissions.INVENTORY_TRANSFER,
    name: 'Transfer Stock',
    module: 'inventory',
    description: 'Initiate and receive inter-branch stock transfers between outlets',
  },
  {
    code: Permissions.RECIPE_READ,
    name: 'View Recipes',
    module: 'recipes',
    description: 'Browse menu recipes, ingredients, and prep instructions',
  },
  {
    code: Permissions.RECIPE_MANAGE,
    name: 'Manage Recipes',
    module: 'recipes',
    description: 'Create and update recipes, versions, and prep specifications',
  },
  {
    code: Permissions.RECIPE_COST_READ,
    name: 'View Food Cost & Margins',
    module: 'recipes',
    description: 'Access food cost percentages, gross margins, and cost sensitivity analysis',
  },
  {
    code: Permissions.CUSTOMER_READ,
    name: 'View Customers',
    module: 'customers',
    description: 'Access customer profiles, order history, and visit stats',
  },
  {
    code: Permissions.CUSTOMER_MANAGE,
    name: 'Manage Customers',
    module: 'customers',
    description: 'Create, update customer profiles, notes, and marketing consent',
  },
  {
    code: Permissions.LOYALTY_READ,
    name: 'View Loyalty & Coupons',
    module: 'customers',
    description: 'View loyalty ledger, point balances, and active coupons',
  },
  {
    code: Permissions.LOYALTY_MANAGE,
    name: 'Manage Loyalty & Coupons',
    module: 'customers',
    description: 'Configure loyalty rules, issue manual adjustments, and create coupons',
  },
  {
    code: Permissions.FEEDBACK_READ,
    name: 'View Customer Feedback',
    module: 'customers',
    description: 'Inspect dining feedback and rating distributions',
  },
  {
    code: Permissions.REPORTS_READ,
    name: 'View Business Reports & Analytics',
    module: 'reports',
    description: 'Access executive sales summaries, tax reports, and performance analytics',
  },
  {
    code: Permissions.REPORTS_EXPORT,
    name: 'Export Reports',
    module: 'reports',
    description: 'Download CSV and PDF business intelligence reports',
  },
  {
    code: Permissions.ADMIN_PLATFORM,
    name: 'Platform Super Admin',
    module: 'admin',
    description: 'Manage tenants, plans, and platform telemetry',
  },
  {
    code: Permissions.APPROVAL_MANAGE,
    name: 'Manager Approvals',
    module: 'pos',
    description: 'Authorize voids, overrides, and sensitive table actions',
  },
  {
    code: Permissions.WASTE_MANAGE,
    name: 'Manage Food Waste',
    module: 'kitchen',
    description: 'Log and review kitchen ingredient and dish waste',
  },
  {
    code: Permissions.TABLE_OPERATIONS,
    name: 'Table Transfer & Merge',
    module: 'pos',
    description: 'Perform table transfers, merges, and seat reassignment',
  },
  {
    code: Permissions.PRINTER_READ,
    name: 'View Printers & Devices',
    module: 'printers',
    description: 'View connected thermal printers, network printers, and hardware configuration',
  },
  {
    code: Permissions.PRINTER_MANAGE,
    name: 'Manage Printers & Devices',
    module: 'printers',
    description: 'Register, edit, delete, and test-print thermal printers and hardware routes',
  },
  {
    code: Permissions.DRAWER_KICK,
    name: 'Open Cash Drawer Solenoid',
    module: 'drawer',
    description: 'Trigger electronic cash drawer kick pulse with audit logging',
  },
  {
    code: Permissions.CHANNEL_READ,
    name: 'View Sales Channels',
    module: 'channels',
    description: 'View online ordering and aggregator integrations (Zomato, Swiggy, ONDC)',
  },
  {
    code: Permissions.CHANNEL_MANAGE,
    name: 'Manage Sales Channels',
    module: 'channels',
    description: 'Configure and toggle aggregator integrations, webhooks, and channel pricing',
  },
  {
    code: Permissions.COMMUNICATION_READ,
    name: 'View Communications',
    module: 'communication',
    description: 'Inspect WhatsApp/SMS delivery logs, message history, and templates',
  },
  {
    code: Permissions.COMMUNICATION_SEND,
    name: 'Send Customer Messages',
    module: 'communication',
    description: 'Trigger WhatsApp/SMS digital receipts, order-ready pings, and feedback requests',
  },
  {
    code: Permissions.COMMUNICATION_MANAGE,
    name: 'Manage Communication Integrations',
    module: 'communication',
    description:
      'Configure WhatsApp BSPs (WATI, Twilio, MSG91, Meta), templates, and auto-dispatch rules',
  },
];

export const SYSTEM_ROLE_PERMISSIONS: Record<ActorRole, Permission[]> = {
  [StaffRole.OWNER]: Object.values(Permissions).filter((p) => p !== Permissions.ADMIN_PLATFORM),
  [StaffRole.MANAGER]: [
    Permissions.TENANT_READ,
    Permissions.OUTLET_READ,
    Permissions.OUTLET_UPDATE,
    Permissions.USER_READ,
    Permissions.STAFF_READ,
    Permissions.STAFF_MANAGE,
    Permissions.INVITATION_MANAGE,
    Permissions.ROLE_READ,
    Permissions.SESSION_MANAGE,
    Permissions.MENU_READ,
    Permissions.MENU_WRITE,
    Permissions.TABLE_READ,
    Permissions.TABLE_WRITE,
    Permissions.ORDER_CREATE,
    Permissions.ORDER_READ,
    Permissions.KITCHEN_UPDATE,
    Permissions.BILLING_MANAGE,
    Permissions.PAYMENT_MANAGE,
    Permissions.DRAWER_READ,
    Permissions.DRAWER_MANAGE,
    Permissions.INVENTORY_READ,
    Permissions.INVENTORY_MANAGE,
    Permissions.INVENTORY_TRANSFER,
    Permissions.RECIPE_READ,
    Permissions.RECIPE_MANAGE,
    Permissions.RECIPE_COST_READ,
    Permissions.CUSTOMER_READ,
    Permissions.CUSTOMER_MANAGE,
    Permissions.LOYALTY_READ,
    Permissions.LOYALTY_MANAGE,
    Permissions.FEEDBACK_READ,
    Permissions.REPORTS_READ,
    Permissions.REPORTS_EXPORT,
    Permissions.APPROVAL_MANAGE,
    Permissions.WASTE_MANAGE,
    Permissions.TABLE_OPERATIONS,
    Permissions.PRINTER_READ,
    Permissions.PRINTER_MANAGE,
    Permissions.DRAWER_KICK,
    Permissions.CHANNEL_READ,
    Permissions.CHANNEL_MANAGE,
    Permissions.COMMUNICATION_READ,
    Permissions.COMMUNICATION_SEND,
    Permissions.COMMUNICATION_MANAGE,
  ],
  [StaffRole.CASHIER]: [
    Permissions.TENANT_READ,
    Permissions.OUTLET_READ,
    Permissions.USER_READ,
    Permissions.ROLE_READ,
    Permissions.MENU_READ,
    Permissions.TABLE_READ,
    Permissions.ORDER_CREATE,
    Permissions.ORDER_READ,
    Permissions.BILLING_MANAGE,
    Permissions.PAYMENT_MANAGE,
    Permissions.DRAWER_READ,
    Permissions.DRAWER_MANAGE,
    Permissions.CUSTOMER_READ,
    Permissions.CUSTOMER_MANAGE,
    Permissions.LOYALTY_READ,
    Permissions.TABLE_OPERATIONS,
    Permissions.PRINTER_READ,
    Permissions.DRAWER_KICK,
    Permissions.COMMUNICATION_SEND,
  ],
  [StaffRole.WAITER]: [
    Permissions.USER_READ,
    Permissions.STAFF_READ,
    Permissions.MENU_READ,
    Permissions.TABLE_READ,
    Permissions.ORDER_CREATE,
    Permissions.ORDER_READ,
    Permissions.KITCHEN_UPDATE,
    Permissions.CUSTOMER_READ,
    Permissions.TABLE_OPERATIONS,
  ],
  [StaffRole.KITCHEN]: [
    Permissions.USER_READ,
    Permissions.MENU_READ,
    Permissions.MENU_WRITE,
    Permissions.ORDER_READ,
    Permissions.KITCHEN_UPDATE,
    Permissions.INVENTORY_READ,
    Permissions.INVENTORY_MANAGE,
    Permissions.RECIPE_READ,
    Permissions.WASTE_MANAGE,
  ],
  [SYSTEM_ROLE_SUPER_ADMIN]: Object.values(Permissions),
};

export const SYSTEM_ROLE_DEFINITIONS: RoleDefinitionDto[] = [
  {
    code: StaffRole.OWNER,
    name: 'Restaurant Owner',
    description: 'Full access across restaurant tenant, outlets, billing, settings, and staff.',
    isSystem: true,
    permissions: SYSTEM_ROLE_PERMISSIONS[StaffRole.OWNER],
  },
  {
    code: StaffRole.MANAGER,
    name: 'Outlet Manager',
    description:
      'Manages daily outlet operations, non-owner staff, menus, tables, and settlements.',
    isSystem: true,
    permissions: SYSTEM_ROLE_PERMISSIONS[StaffRole.MANAGER],
  },
  {
    code: StaffRole.CASHIER,
    name: 'Counter Cashier',
    description: 'Handles consolidated billing, GST invoices, and cash/card/UPI settlement.',
    isSystem: true,
    permissions: SYSTEM_ROLE_PERMISSIONS[StaffRole.CASHIER],
  },
  {
    code: StaffRole.WAITER,
    name: 'Waiter / Captain',
    description: 'Activates dining tables, assists ordering, and serves ready kitchen tickets.',
    isSystem: true,
    permissions: SYSTEM_ROLE_PERMISSIONS[StaffRole.WAITER],
  },
  {
    code: StaffRole.KITCHEN,
    name: 'Kitchen Staff',
    description: 'Operates KDS tickets and out-of-stock toggles in real time.',
    isSystem: true,
    permissions: SYSTEM_ROLE_PERMISSIONS[StaffRole.KITCHEN],
  },
];

export function getPermissionsForRole(role: ActorRole | string | undefined): Permission[] {
  if (!role) return [];
  return SYSTEM_ROLE_PERMISSIONS[role as ActorRole] ?? [];
}

export function hasPermission(
  role: ActorRole | string | undefined,
  permission: Permission,
): boolean {
  const perms = getPermissionsForRole(role);
  return perms.includes(permission);
}

export function hasAllPermissions(
  role: ActorRole | string | undefined,
  required: Permission[],
): boolean {
  if (required.length === 0) return true;
  const perms = getPermissionsForRole(role);
  return required.every((p) => perms.includes(p));
}
