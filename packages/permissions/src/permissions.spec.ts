import assert from 'node:assert/strict';
import test from 'node:test';
import { StaffRole, SYSTEM_ROLE_SUPER_ADMIN } from '@autonex/types';
import { getPermissionsForRole, hasAllPermissions, hasPermission, Permissions } from './index';

test('OWNER receives full tenant & outlet permissions without platform admin', () => {
  assert.equal(hasPermission(StaffRole.OWNER, Permissions.TENANT_UPDATE), true);
  assert.equal(hasPermission(StaffRole.OWNER, Permissions.OUTLET_CREATE), true);
  assert.equal(hasPermission(StaffRole.OWNER, Permissions.ADMIN_PLATFORM), false);
});

test('WAITER is restricted from tenant/outlet administration and billing', () => {
  assert.equal(hasPermission(StaffRole.WAITER, Permissions.ORDER_CREATE), true);
  assert.equal(hasPermission(StaffRole.WAITER, Permissions.OUTLET_CREATE), false);
  assert.equal(hasPermission(StaffRole.WAITER, Permissions.BILLING_MANAGE), false);
});

test('hasAllPermissions validates multi-permission checks cleanly', () => {
  assert.equal(
    hasAllPermissions(StaffRole.MANAGER, [Permissions.OUTLET_READ, Permissions.STAFF_MANAGE]),
    true,
  );
  assert.equal(hasAllPermissions(StaffRole.MANAGER, [Permissions.OUTLET_CREATE]), false);
  assert.ok(getPermissionsForRole(SYSTEM_ROLE_SUPER_ADMIN).includes(Permissions.ADMIN_PLATFORM));
});

test('Phase 1 POS permissions (APPROVAL_MANAGE, TABLE_OPERATIONS, WASTE_MANAGE) are correctly scoped', () => {
  // Manager & Owner can approve
  assert.equal(hasPermission(StaffRole.OWNER, Permissions.APPROVAL_MANAGE), true);
  assert.equal(hasPermission(StaffRole.MANAGER, Permissions.APPROVAL_MANAGE), true);
  assert.equal(hasPermission(StaffRole.CASHIER, Permissions.APPROVAL_MANAGE), false);
  assert.equal(hasPermission(StaffRole.WAITER, Permissions.APPROVAL_MANAGE), false);

  // Table operations
  assert.equal(hasPermission(StaffRole.WAITER, Permissions.TABLE_OPERATIONS), true);
  assert.equal(hasPermission(StaffRole.CASHIER, Permissions.TABLE_OPERATIONS), true);
  assert.equal(hasPermission(StaffRole.MANAGER, Permissions.TABLE_OPERATIONS), true);

  // Waste management
  assert.equal(hasPermission(StaffRole.KITCHEN, Permissions.WASTE_MANAGE), true);
  assert.equal(hasPermission(StaffRole.MANAGER, Permissions.WASTE_MANAGE), true);
  assert.equal(hasPermission(StaffRole.WAITER, Permissions.WASTE_MANAGE), false);
});

test('Phase 4B Communication permissions are properly mapped to roles', () => {
  assert.equal(hasPermission(StaffRole.OWNER, Permissions.COMMUNICATION_MANAGE), true);
  assert.equal(hasPermission(StaffRole.MANAGER, Permissions.COMMUNICATION_MANAGE), true);
  assert.equal(hasPermission(StaffRole.CASHIER, Permissions.COMMUNICATION_MANAGE), false);

  assert.equal(hasPermission(StaffRole.CASHIER, Permissions.COMMUNICATION_SEND), true);
  assert.equal(hasPermission(StaffRole.WAITER, Permissions.COMMUNICATION_SEND), false);
});

test('Phase 4C Reservation and Waitlist permissions are properly mapped to roles', () => {
  // Owner and Manager have full reservation & waitlist permissions
  assert.equal(hasPermission(StaffRole.OWNER, Permissions.RESERVATION_MANAGE), true);
  assert.equal(hasPermission(StaffRole.MANAGER, Permissions.RESERVATION_MANAGE), true);
  assert.equal(hasPermission(StaffRole.CASHIER, Permissions.RESERVATION_MANAGE), true);
  assert.equal(hasPermission(StaffRole.WAITER, Permissions.RESERVATION_MANAGE), false);

  // Waiter can read reservations and manage waitlist
  assert.equal(hasPermission(StaffRole.WAITER, Permissions.RESERVATION_READ), true);
  assert.equal(hasPermission(StaffRole.WAITER, Permissions.WAITLIST_MANAGE), true);
  assert.equal(hasPermission(StaffRole.KITCHEN, Permissions.RESERVATION_READ), false);
  assert.equal(hasPermission(StaffRole.KITCHEN, Permissions.WAITLIST_READ), false);
});
