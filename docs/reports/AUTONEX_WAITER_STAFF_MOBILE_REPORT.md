# AutoNex Restaurant OS — Waiter & Staff Mobile Experience Implementation Report

**Product Mission:** Making Small Cities Digital  
**Product Tagline:** Smart Restaurant Management. Made Simple.  
**Audience:** Restaurant owners, managers, floor captains, and waiters in Tier-2/Tier-3 Indian cities using ordinary Android smartphones.  
**Date:** November 2026  
**Status:** COMPLETED & PRODUCTION-VERIFIED  

---

## 1. Executive Summary

In Indian restaurants across small cities and emerging towns, waiters traditionally rely on paper KOT slips or repeatedly walk to the cashier's billing desk to check table status, punch orders, and see if food is ready. This creates floor bottlenecks, delayed service, and billing errors.

With the **AutoNex Waiter & Staff Mobile Experience**, any waiter can log in using their personal Android smartphone (Chrome browser) and instantly:
- View assigned, occupied, and available dining floor tables.
- Self-claim or release tables with a single tap.
- Punch table orders directly from the table, complete with variant customizations and chef instructions, firing instant KOTs to the kitchen.
- Receive instant sound (synthesized audio chime) and vibration alerts when customers place QR orders or trigger Call Waiter / Service Requests (Water, Cutlery, Bill).
- Accept and resolve customer service requests on the spot.
- Track kitchen food readiness (`KitchenStatus.READY`) and mark tickets as "Delivered to Table" (`KitchenStatus.SERVED`).
- Operate within strict RBAC boundaries: waiters cannot alter menu prices, view cashier cash drawers or Z-reports, or tamper with chef prep statuses.

---

## 2. Architecture & Reused Capabilities

Following AutoNex architecture principles, this module was implemented as a seamless mobile upgrade to the existing platform—avoiding any separate codebases or duplicate order engines:

| Module / Capability | Reused Existing Component | Enhancement for Staff Mobile |
| :--- | :--- | :--- |
| **Order Placement Engine** | `POST /api/v1/orders/staff` (`OrderingService.placeStaffOrder`) | Reused directly. Generates sequential KOT numbers, opens table dining sessions, and dispatches KDS tickets. |
| **Floor & Session Data** | `GET /api/v1/sessions` (`OrderingService.listFloorSessions`) | Enhanced to return `assignedWaiter: { id, name, phone }` alongside table occupation and active round details. |
| **Table Infrastructure** | `RestaurantTable` model & `TablesService` | Added `assigned_waiter_id` foreign key referencing `Membership` with RLS tenant isolation. |
| **Service Requests** | `ServiceRequestsService` & `PublicServiceRequestsController` | Real-time WebSocket bridge and one-tap accept (`/accept`) and complete (`/status`) endpoints. |
| **Kitchen Coordination** | `KitchenService.transitionOrderStatus` | Reused existing waiter transition permission (`READY -> SERVED`) while enforcing chef-only restrictions on earlier stages. |
| **Real-time Gateway** | `KitchenGateway` on `/kds` namespace | Listens for `kds.event`, `floor.event`, and `service_request.event` with audio/haptic trigger and 10s polling fallback. |

---

## 3. Database Changes & Migrations

### Migration: `20261118000500_waiter_table_assignment`
Applied cleanly to PostgreSQL without data loss or downtime:

```sql
-- AlterTable
ALTER TABLE "restaurant_tables" ADD COLUMN "assigned_waiter_id" UUID;

-- AddForeignKey
ALTER TABLE "restaurant_tables" ADD CONSTRAINT "restaurant_tables_assigned_waiter_id_fkey" 
  FOREIGN KEY ("assigned_waiter_id") REFERENCES "memberships"("id") 
  ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "restaurant_tables_assigned_waiter_id_idx" ON "restaurant_tables"("assigned_waiter_id");
```

### Prisma Schema Updates (`prisma/schema.prisma`):
- `RestaurantTable`: Added `assignedWaiterId String? @map("assigned_waiter_id") @db.Uuid` and relation `assignedWaiter Membership? @relation("TableAssignedWaiter", fields: [assignedWaiterId], references: [id], onDelete: SetNull)`.
- `Membership`: Added reverse relation `assignedTables RestaurantTable[] @relation("TableAssignedWaiter")`.

---

## 4. Backend APIs & Security Implementation

### 1. Waiter Table Assignment Endpoint
- **Route:** `PATCH /api/v1/tables/:id/assign-waiter`
- **Controller:** `@Roles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.WAITER)`
- **Security Logic:**
  - **Waiters (`StaffRole.WAITER`):** Can only claim a table to their own `membershipId` (`waiterMembershipId === principal.membershipId`) or release a table previously assigned to them (`waiterMembershipId === null`). Attempting to assign to any other waiter immediately throws `ForbiddenException`.
  - **Managers & Owners (`StaffRole.MANAGER`, `StaffRole.OWNER`):** Can assign any active staff member within the outlet or unassign tables.
  - **Tenant & Outlet Isolation:** Checks `table.outletId === ctx.outletId` and verifies the assigned waiter belongs to the same outlet.

### 2. Waiter Staff Listing Access
- **Route:** `GET /api/v1/auth/staff`
- **Controller:** Updated `@Roles` to include `StaffRole.WAITER` so waiters can view active staff and assigned colleagues.

### 3. Permissions Package (`@autonex/permissions`)
- Added `Permissions.STAFF_READ` to `StaffRole.WAITER` matrix in `packages/permissions/src/index.ts`.

---

## 5. Mobile-First Web Frontend Experience

### 1. Dedicated Staff Mobile Terminal: `/dashboard/waiter`
- **Route:** `apps/web/src/app/dashboard/waiter/page.tsx`
- **PWA Ready:** Added `apps/web/public/manifest.json` and viewport configuration in `apps/web/src/app/layout.tsx`.
- **Touch-First Design:**
  - Standard touch target sizes $\ge 48\text{px}$ for buttons and tabs.
  - Floating action indicators and sliding bottom-sheet drawers for item ordering and table session details.
  - High-contrast badges for table occupancy (`Occupied` in amber, `Available` in emerald).
  - Sticky bottom tab bar for fast single-thumb navigation (`My Tables`, `All Tables`, `Requests`, `Ready`).

### 2. Real-Time Alert System
- **Synthesized Audio Chime:** Utilizes the browser's native Web Audio API (`OscillatorNode` at 587.33Hz D5 note with exponential gain decay). Works instantly with zero external audio assets or CDNs required.
- **Haptic Vibration:** Falls back gracefully to `navigator.vibrate([150, 80, 150])` on Android devices.
- **QR Order Banner:** Live notification banner appears at the top of the screen when customers order via table QR, showing Table Number, KOT Number, Item count, and a direct "View Table" button.
- **Deduplication:** Uses in-memory `Set` of processed event IDs to prevent duplicate alerts.
- **Dual Transport:** Primary connection over Socket.IO `/kds` namespace with an automatic 10-second polling fallback.

### 3. Mobile Order Taking Sheet
- Search bar with instant real-time filtering across menu items.
- Horizontal category chips (e.g. Starters, Main Course, Breads, Beverages).
- Veg / Non-Veg / Vegan dietary indicators.
- Quantity counters with single-tap increment/decrement buttons.
- Item customization modal for modifier selection (Extra Cheese, Spicy, etc.) and cooking instructions.
- Instant KOT dispatch: fires order directly to the kitchen KDS, updates table status, and opens dining session automatically.

### 4. Service Request Management Tab
- Displays pending customer calls (Call Waiter, Water, Extra Cutlery, Napkins, Bill).
- One-tap "Accept Call" assigns the request to the waiter and notifies team.
- One-tap "Mark Done" completes the request.

### 5. Kitchen Ready Delivery Tab
- Displays all KOTs in `KitchenStatus.READY` state with elapsed time.
- One-tap "Delivered to Table (Mark Served)" advances the ticket to `KitchenStatus.SERVED`.
- Waiters are strictly blocked from chef transitions (`NEW -> PREPARING -> READY`), preventing accidental kitchen status alterations.

### 6. Role-Tailored Navigation (`dashboard-shell.tsx`)
For users logged in as `StaffRole.WAITER`:
- Shows only operational links: **Waiter Station**, **Take Order**, **Dining Floor**, and **Kitchen KDS**.
- Hides managerial and financial screens: Cash Drawer, Billing, Recipes, Inventory, Outlets, and Settings.

---

## 6. Verification & Test Results

### 1. End-to-End Automated Verification Script (`scripts/verify-waiter-mobile.cjs`)
All 12 validation checkpoints passed 100%:
1. `[PASS]` Owner authenticated successfully for outlet.
2. `[PASS]` Created authorized Waiter session for Sunil Waiter.
3. `[PASS]` Waiter strictly blocked from financial cash drawer reports (`GET /drawer/z-reports` -> HTTP 403 Forbidden).
4. `[PASS]` Tables listed with `assignedWaiter` property present.
5. `[PASS]` Waiter successfully claimed Table T1 (Assigned: "Sunil Waiter", HTTP 200).
6. `[PASS]` Waiter strictly prevented from assigning tables to other members (HTTP 403 Forbidden).
7. `[PASS]` Floor Sessions API returned Table T1 with `assignedWaiter: "Sunil Waiter"`.
8. `[PASS]` Mobile dine-in order submitted: KOT #11 for Table T1; dining session opened automatically.
9. `[PASS]` Add-on round order placed: Round #2, KOT #12.
10. `[PASS]` Customer Call Waiter / Service Request handled: Accepted and Completed by waiter.
11. `[PASS]` Waiter inspected READY orders: KOT #11 ready for delivery; waiter confirmed serving order to table (`KitchenStatus.SERVED`); waiter unauthorized KDS transition attempt strictly blocked (HTTP 403 Forbidden).
12. `[PASS]` Table T1 successfully unassigned.

### 2. Backend Unit & Regression Test Suites
- **Test Suites:** 19 passed out of 19 total.
- **Tests:** 158 passed out of 158 total.
- **Specific Suite:** `apps/api/test/waiter-table-assignment.spec.ts` (6 comprehensive test cases for self-claim, release, manager delegation, and forbidden cross-assignment).

### 3. Static Typecheck, Lint & Production Build
- **ESLint:** Both `apps/api` and `apps/web` passed with 0 errors and 0 warnings.
- **Turborepo Production Build (`pnpm turbo run build`):**
  - All 6 packages compiled successfully.
  - Next.js 15.5.29 generated all 27 static and dynamic routes.
  - Route `/dashboard/waiter` compiled as static page (10.5 kB, First Load JS 169 kB).

---

## 7. Status Breakdown

| Feature / Requirement | Status | Notes |
| :--- | :--- | :--- |
| **Responsive Staff Mobile Dashboard** | `COMPLETED` | Live at `/dashboard/waiter`, mobile-optimized with 48px touch targets. |
| **Table Management & Claiming** | `COMPLETED` | Waiter self-claim/release and manager assignment delegation. |
| **Mobile Dine-in Ordering** | `COMPLETED` | Search, categories, modifiers, cooking notes, instant KOT firing. |
| **QR Order Alert System** | `COMPLETED` | Live banner, synthesized audio chime, haptic vibration fallback. |
| **Service Request Handling** | `COMPLETED` | Real-time queue, accept call, and mark done actions. |
| **Kitchen Ready Coordination** | `COMPLETED` | View ready tickets and one-tap "Mark Served" confirmation. |
| **Staff RBAC & Tenant Security** | `COMPLETED` | Waiters blocked from drawer Z-reports, unauthorized table assignments, and chef KDS statuses. |
| **PWA Mobile Manifest** | `COMPLETED` | `manifest.json` configured with standalone display mode. |
| **Zero Database Resets / Zero Regressions** | `COMPLETED` | Clean Prisma migration, all 19 test suites passing. |

