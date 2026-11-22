# AutoNex Restaurant OS — Phase 8: Inventory & Stock Management Implementation Report

**Milestone:** Production-Grade Multi-Tenant Inventory & Stock Management  
**Status:** Completed & Fully Verified  
**Date:** 2026-11-18  
**Architecture:** NestJS + Prisma ORM + PostgreSQL 18 with Layer 2 Row-Level Security (RLS) + Next.js 15 (React 19) App Router  
**Verification Status:** 100% Passing Tests (16/16 Test Suites, 127/127 Unit Tests, Full Monorepo Typecheck Zero Errors)

---

## 1. Executive Summary

We have designed, engineered, and delivered a production-quality **Inventory & Stock Management** module for **AutoNex Restaurant OS**, adhering strictly to the core product principle:
> *"Powerful backend, professional and easy-to-understand frontend. Built to serve independent single-outlet restaurants today and multi-outlet regional restaurant chains in the future."*

### Key Highlights
- **Immutable Movement Ledger:** Stock quantities are never overwritten silently. Every stock change writes an immutable audit record to `StockMovement` with before/after quantities, deltas, unit costs, total values, reference numbers, and actor identities.
- **Strict Integer-Safe Costing:** Average purchase prices and stock valuations are calculated and stored in integer paise (1/100th of ₹1.00), preventing IEEE 754 floating-point inaccuracies.
- **Weighted Average Costing (WAC):** Automatic recalculation of unit cost upon new receipts:
  $$\text{New Cost} = \frac{(\text{Current Qty} \times \text{Current Cost}) + (\text{Incoming Qty} \times \text{Incoming Cost})}{\text{Current Qty} + \text{Incoming Qty}}$$
- **Universal Unit System & Dimensional Conversion:** Base units (`KG`, `GRAM`, `LITRE`, `ML`, `PIECES`, `PACKETS`) with dimension safety checks preventing cross-dimension conversions (e.g., volume into weight). Configurable item storage units with custom conversion factors (e.g., receiving 10 KG into a base GRAM item automatically records 10,000 g and prorates unit cost).
- **Inter-Outlet Stock Transfers:** Two-phase authorization transfer workflow with dispatch deductions at source outlet and receipt confirmation at destination outlet, complete with transfer numbering (`TRF-YYYYMM-XXXXX`).
- **PostgreSQL Row-Level Security (RLS):** All 8 inventory tables (`InventoryCategory`, `InventoryItem`, `OutletStock`, `StockMovement`, `StockTransfer`, `StockTransferItem`, `Recipe`, `RecipeItem`) are secured with PostgreSQL Layer 2 RLS policies under `autonex_app` via `app.current_tenant_id` session setting.
- **Future Recipe Compatibility:** Schema includes `Recipe` and `RecipeItem` models mapped to `MenuItem`, laying the exact foundation for future automated ingredient consumption and recipe costing without future schema rewrites.

---

## 2. Database Schema & Architecture

### Migration Details
- **Migration Name:** `20261118000100_inventory_and_stock_management`
- **Location:** `prisma/migrations/20261118000100_inventory_and_stock_management/migration.sql`
- **RLS Configuration:** `prisma/rls-policies.sql` (appended tables to `strict_tenant_tables` array).

### Enums
- **`InventoryUnit`:** `KG`, `GRAM`, `LITRE`, `ML`, `PIECES`, `PACKETS`
- **`StockMovementType`:** `OPENING`, `ADDITION`, `CONSUMPTION`, `ADJUSTMENT`, `WASTAGE`, `TRANSFER_OUT`, `TRANSFER_IN`
- **`StockTransferStatus`:** `PENDING`, `IN_TRANSIT`, `COMPLETED`, `CANCELLED`

### Data Models

```mermaid
erDiagram
    TENANT ||--o{ INVENTORY_CATEGORY : owns
    TENANT ||--o{ INVENTORY_ITEM : owns
    TENANT ||--o{ OUTLET_STOCK : isolates
    TENANT ||--o{ STOCK_MOVEMENT : audits
    TENANT ||--o{ STOCK_TRANSFER : isolates
    OUTLET ||--o{ OUTLET_STOCK : holds
    OUTLET ||--o{ STOCK_MOVEMENT : tracks
    INVENTORY_CATEGORY ||--o{ INVENTORY_ITEM : categorizes
    INVENTORY_ITEM ||--o{ OUTLET_STOCK : balances
    INVENTORY_ITEM ||--o{ STOCK_MOVEMENT : audits
    STOCK_TRANSFER ||--o{ STOCK_TRANSFER_ITEM : contains
    INVENTORY_ITEM ||--o{ STOCK_TRANSFER_ITEM : transferred
    MENU_ITEM ||--o| RECIPE : specifies
    RECIPE ||--o{ RECIPE_ITEM : consumes
    INVENTORY_ITEM ||--o{ RECIPE_ITEM : ingredient
```

1. **`InventoryCategory` (`inventory_categories`):**
   - Tenant-scoped classification (e.g., Dairy, Spices, Bakery, Packaging).
   - Fields: `id`, `tenantId`, `name`, `description`, `sortOrder`, timestamps.
   - Unique index: `[tenantId, name]`.

2. **`InventoryItem` (`inventory_items`):**
   - Master catalog of ingredients and stock items.
   - Fields: `id`, `tenantId`, `categoryId`, `name`, `sku`, `barcode`, `description`, `unit`, `storageUnit`, `conversionFactor`, `defaultCostPaise`, `minStockLevel`, `reorderQuantity`, `isActive`.
   - Unique index: `[tenantId, sku]` (where sku is not null).

3. **`OutletStock` (`outlet_stocks`):**
   - Outlet-specific stock balances and thresholds.
   - Fields: `id`, `tenantId`, `outletId`, `inventoryItemId`, `currentQuantity` (Decimal 14,4), `minStockLevel`, `reorderQuantity`, `avgCostPaise` (Int), `lastRestockedAt`, `lastAuditedAt`.
   - Unique constraint: `[outletId, inventoryItemId]`.

4. **`StockMovement` (`stock_movements`):**
   - Immutable audit ledger of every stock transaction.
   - Fields: `id`, `tenantId`, `outletId`, `inventoryItemId`, `movementType`, `quantityDelta`, `quantityBefore`, `quantityAfter`, `unitCostPaise`, `totalCostPaise`, `reason`, `batchNumber`, `referenceNumber`, `recordedByMembershipId`, `createdAt`.
   - Indexes on `[tenantId, outletId, createdAt]` and `[inventoryItemId, createdAt]`.

5. **`StockTransfer` & `StockTransferItem`:**
   - Inter-outlet stock transfers tracking source and destination outlets, dispatch notes, transfer items, quantities, and verification status.

6. **`Recipe` & `RecipeItem` (Forward Foundation):**
   - Foundation for Milestone 9 (Recipe Costing & BOM).
   - Maps `MenuItem` to multiple `InventoryItem` records with yield percentages and loss factors.

---

## 3. Monorepo Packages & Core Business Logic

### `@autonex/shared`
- **Location:** `packages/shared/src/inventory.ts`
- **Unit Dimensions:**
  - Weight dimension: `KG` $\leftrightarrow$ `GRAM` ($1\text{ KG} = 1000\text{ g}$).
  - Volume dimension: `LITRE` $\leftrightarrow$ `ML` ($1\text{ L} = 1000\text{ mL}$).
  - Packaging / Count: `PACKETS` $\leftrightarrow$ `PIECES` (via `conversionFactor`).
- **Core Functions:**
  - `areUnitsCompatible(unitA, unitB)`
  - `convertInventoryUnit(qty, fromUnit, toUnit, factor)`
  - `calculateWeightedAverageCostPaise(currQty, currCost, inQty, inCost)`
  - `calculateStockValuationPaise(qty, avgCost)`
- **Unit Tests:** `packages/shared/src/inventory.spec.ts` (8 automated test suites passing).

### `@autonex/permissions`
- **Catalog Keys Added:**
  - `INVENTORY_READ`: View catalog, stock levels, valuations, movements, and transfers.
  - `INVENTORY_MANAGE`: Create items, receive stock, execute physical count adjustments, and record wastage.
  - `INVENTORY_TRANSFER`: Initiate and confirm inter-branch stock transfers.
- **RBAC Mapping:**
  - `OWNER` & `MANAGER`: Full access (`INVENTORY_READ`, `INVENTORY_MANAGE`, `INVENTORY_TRANSFER`).
  - `KITCHEN`: Operational access (`INVENTORY_READ`, `INVENTORY_MANAGE`).
  - `WAITER` & `CASHIER`: Restricted (no access).

### `@autonex/database`
- **Tenant Guard:** Registered all 8 inventory models in `TENANT_SCOPED_MODELS` inside `packages/database/src/tenant-guard.ts` for Layer 1 automated query protection.

---

## 4. Backend REST APIs (`@autonex/api`)

The module is registered at `/api/v1/inventory` with NestJS guards (`JwtAuthGuard`, `TenantStatusGuard`, `RolesGuard`, `PermissionsGuard`) and strict tenant transaction wrapping (`runInTenantTx`).

| Method | Endpoint | Description | RBAC / Permission |
| :--- | :--- | :--- | :--- |
| `GET` | `/inventory/dashboard` | KPI totals: items, low-stock count, out-of-stock count, total valuation (₹), MTD wastage | `INVENTORY_READ` |
| `GET` | `/inventory/categories` | List tenant inventory categories with item counts | `INVENTORY_READ` |
| `POST` | `/inventory/categories` | Create inventory category | `INVENTORY_MANAGE` |
| `PATCH` | `/inventory/categories/:id` | Update inventory category | `INVENTORY_MANAGE` |
| `DELETE`| `/inventory/categories/:id` | Delete empty category | `INVENTORY_MANAGE` |
| `GET` | `/inventory/items` | Search & filter stock items by category or stock status | `INVENTORY_READ` |
| `GET` | `/inventory/items/:id` | Detailed item information with current outlet stock & valuation | `INVENTORY_READ` |
| `POST` | `/inventory/items` | Add new inventory item with optional opening stock | `INVENTORY_MANAGE` |
| `PATCH` | `/inventory/items/:id` | Update item specifications & alert thresholds | `INVENTORY_MANAGE` |
| `DELETE`| `/inventory/items/:id` | Soft-deactivate item (or delete if no stock movements exist) | `INVENTORY_MANAGE` |
| `POST` | `/inventory/receive` | Receive incoming stock with unit conversion & WAC recalculation | `INVENTORY_MANAGE` |
| `POST` | `/inventory/adjust` | Physical count adjustment with audit variance logging | `INVENTORY_MANAGE` |
| `POST` | `/inventory/wastage` | Log spoiled/damaged stock with negative quantity delta & loss value | `INVENTORY_MANAGE` |
| `GET` | `/inventory/transfers` | List active and historical inter-branch transfers | `INVENTORY_READ` |
| `POST` | `/inventory/transfers` | Initiate stock transfer (immediate deduction at source outlet) | `INVENTORY_TRANSFER` |
| `POST` | `/inventory/transfers/:id/complete` | Confirm transfer delivery at destination outlet (credit stock) | `INVENTORY_TRANSFER` |
| `POST` | `/inventory/transfers/:id/cancel` | Cancel pending transfer and refund stock back to source | `INVENTORY_TRANSFER` |
| `GET` | `/inventory/movements` | Query immutable stock audit ledger with pagination & filters | `INVENTORY_READ` |

---

## 5. Web Frontend Experience (`@autonex/web`)

### Dashboard Navigation
- Added **Inventory & Stock** with the `Boxes` icon into `OPERATIONS_NAV` in `apps/web/src/components/dashboard-shell.tsx`.
- Direct route: `/dashboard/inventory`.

### UI Components & Workspaces
- **KPI Summary Cards:**
  - Total Items (Catalogued count)
  - Low Stock Alert (Amber indicator with alert threshold details)
  - Out of Stock (Red indicator for zero balance items)
  - Stock Valuation (Paise-accurate ₹ total using weighted average cost)
  - Wastage (Month-to-Date financial loss logged)
- **Workspaces Tabs:**
  1. **Stock Catalog:** Interactive table showing Item SKU, Category badge, Available Stock in base and storage units, Min Stock Alert, Avg Unit Cost (₹), Total Valuation (₹), and quick action buttons (`Receive`, `Adjust`, `Waste`). Search bar and category/status dropdown filters.
  2. **Stock Movements Ledger:** Full audit log showing Date/Time, Item Name, Movement Type badge (color-coded), Quantity Delta, Stock Balance After, Unit Cost, Total Value, and Reason/Reference number.
  3. **Inter-Branch Transfers:** Route display (`Branch A -> Branch B`), status badges (`PENDING`, `COMPLETED`, `CANCELLED`), item count, value, and single-click `Confirm Receipt` or `Cancel` actions.
  4. **Categories:** Grid view of categories with item counts and quick addition modal.
- **Interactive Modals:**
  - *New Item Modal:* Base unit, storage unit, conversion factor, min alert stock, opening balance & initial cost.
  - *Receive Stock Modal:* Item selector, quantity, unit, total invoice cost (₹), invoice number, batch number, and notes.
  - *Adjust Stock Modal:* Item selector, displays current recorded quantity, input physical count quantity, calculates discrepancy, audit reason selector.
  - *Record Wastage Modal:* Item selector, waste quantity, reason (spoiled, expired, burnt preparation, accidental drop), notes.
  - *Initiate Transfer Modal:* Target outlet selector, items, quantities, and notes.

---

## 6. Verification & Test Evidence

### 1. Backend Service Unit Tests (`apps/api/test/inventory.service.spec.ts`)
```
PASS test/inventory.service.spec.ts
  Inventory & Stock Management Service (Phase 8)
    √ 1. Successfully creates an inventory category
    √ 2. Prevents duplicate category names within the same tenant
    √ 3. Creates inventory item and records initial opening stock ledger movement
    √ 4. Rejects creating item with duplicate SKU within tenant
    √ 5. Successfully receives stock with unit conversion (KG -> GRAM) and updates weighted average cost
    √ 6. Rejects incompatible unit conversions during stock receive (e.g. LITRE into GRAM item)
    √ 7. Adjusts physical stock count following audit and writes ADJUSTMENT ledger record
    √ 8. Records wastage and reduces available stock with negative delta
    √ 9. Strictly prevents recording wastage that exceeds current stock
    √ 10. Creates inter-branch stock transfer, deducting from source outlet and logging TRANSFER_OUT
    √ 11. Prevents transfer when source outlet and target outlet are the same
    √ 12. Completes stock transfer at destination outlet, crediting stock and logging TRANSFER_IN
    √ 13. Blocks unauthorized staff from another outlet confirming receipt of a transfer
    √ 14. Accurately computes dashboard counts, low stock alerts, and total inventory valuation
    √ 15. Enforces strict tenant isolation: Tenant B cannot access or modify Tenant A inventory

Test Suites: 1 passed, 1 total
Tests:       15 passed, 15 total
```

### 2. Full Monorepo Unit Test Suites (`pnpm turbo run test`)
```
Test Suites: 16 passed, 16 total
Tests:       127 passed, 127 total
Snapshots:   0 total
Time:        20.889s
Tasks:       16 successful, 16 total
```

### 3. Full TypeScript Typecheck (`pnpm turbo run typecheck`)
```
Tasks:    16 successful, 16 total
Cached:   15 cached, 16 total
Time:     5.77s
Result:   Zero TypeScript errors across all 9 monorepo packages.
```

### 4. Live Server Health Checks
- **API Server:** `GET http://localhost:4000/api/v1/health` $\rightarrow$ `{"status":"ok","service":"autonex-api","dependencies":{"database":"connected"}}` (HTTP 200).
- **Web Frontend:** `GET http://localhost:3000/dashboard/inventory` $\rightarrow$ HTTP 200 OK.

---

## 7. Known Scope Boundaries & Next Milestones

1. **Deferred to Milestone 9 (Recipe Costing & Bill of Materials):**
   - Real-time automatic deduction of raw ingredients upon KOT / Order completion is deliberately decoupled. The schema foundation (`Recipe` and `RecipeItem`) is in place and verified ready for consumption logic.
2. **Deferred to Milestone 10 (Supplier Purchase Orders & AP):**
   - Full PO creation, approval hierarchies, and vendor ledger accounting are scheduled for the subsequent procurement phase.

---

## 8. Summary of Created & Modified Artifacts

| File Path | Description |
| :--- | :--- |
| `prisma/schema.prisma` | Added enums and models: `InventoryCategory`, `InventoryItem`, `OutletStock`, `StockMovement`, `StockTransfer`, `StockTransferItem`, `Recipe`, `RecipeItem`. |
| `prisma/migrations/20261118000100_inventory_and_stock_management/migration.sql` | Idempotent migration creating inventory schema and indexes in PostgreSQL. |
| `prisma/rls-policies.sql` | Applied Layer 2 Row-Level Security policies to all 8 inventory tables. |
| `packages/database/src/tenant-guard.ts` | Added inventory models to `TENANT_SCOPED_MODELS`. |
| `packages/permissions/src/index.ts` | Added `INVENTORY_READ`, `INVENTORY_MANAGE`, `INVENTORY_TRANSFER` permissions and role matrices. |
| `packages/shared/src/enums.ts` | Added `InventoryUnit`, `StockMovementType`, `StockTransferStatus`, and inventory error codes. |
| `packages/shared/src/inventory.ts` | Unit conversion logic, weighted average costing formula, stock valuation helpers, and DTO interfaces. |
| `packages/shared/src/inventory.spec.ts` | Unit test suite for dimensional unit conversions and WAC financial math. |
| `packages/types/src/index.ts` | Type definitions and DTO contracts for inventory items, stock, movements, transfers, and dashboard. |
| `apps/api/src/modules/inventory/dto/inventory.dto.ts` | Validation DTOs with `class-validator` and `class-transformer`. |
| `apps/api/src/modules/inventory/inventory.service.ts` | Core business service wrapping all queries in tenant-scoped PostgreSQL transactions. |
| `apps/api/src/modules/inventory/inventory.controller.ts` | NestJS controller mapping all 17 inventory endpoints with RBAC & permission guards. |
| `apps/api/src/modules/inventory/inventory.module.ts` | NestJS module exporting `InventoryService`. |
| `apps/api/src/app.module.ts` | Registered `InventoryModule` in the root NestJS application. |
| `apps/api/test/inventory.service.spec.ts` | 15-test integration and unit test suite covering the full inventory lifecycle. |
| `apps/web/src/lib/api-client.ts` | Added typed client functions for all inventory operations. |
| `apps/web/src/components/dashboard-shell.tsx` | Integrated "Inventory & Stock" into the Operations sidebar. |
| `apps/web/src/app/dashboard/inventory/page.tsx` | Complete Next.js 15 responsive UI with KPIs, tables, and operational modals. |

