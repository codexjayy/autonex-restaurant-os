# AutoNex Restaurant OS — Recipe Management & Food Costing Module Implementation Report

**Document Status:** Complete & Verified  
**Date:** November 18, 2026  
**Audience:** Restaurant Owners, Executive Chefs, ERP Product Architects, General Managers  

---

## 1. Executive Summary

AutoNex Restaurant OS has been upgraded with a production-grade **Recipe Management and Food Costing** engine. This module seamlessly bridges the Menu catalog with the back-of-house Inventory and Ordering modules, giving restaurant operators precise financial visibility into their Cost of Goods Sold (COGS), real-time dish margins, batch sub-recipes, and controlled stock deduction.

### Key Capabilities Delivered:
1. **Interactive Recipe Formulation:** Direct linkage between Menu Items (`MenuItem`) and raw ingredients (`InventoryItem`), with flexible recipe units (grams, kg, ml, litres, pieces), preparation yield, and serving size.
2. **Sub-Recipes (Prep Batches):** Full support for intermediate batches (e.g. 5-Litre Tomato Makhani Gravy base, 10-kg Pizza Dough batch) with recursive costing into parent dish recipes and circular dependency rejection.
3. **Rigorous Financial Engineering:** Strict integer paise calculations for ingredient costs, total dish costs, cost per serving, gross profit per serving, food cost percentage ($(\text{Cost} / \text{Selling Price}) \times 100$), and gross margin percentage.
4. **Target Selling Price Calculator:** Instant calculator that computes the mathematically required menu selling price to hit target food cost percentages (e.g. 28% or 30%) with gross vs net profit education.
5. **Controlled Inventory Stock Deduction:** Order ingredient consumption preview with stock sufficiency checks, atomic and idempotent stock deduction (`StockMovementType.CONSUMPTION`), and full cancellation reversal (`StockMovementType.ADDITION`).
6. **Role-Based Confidentiality (RBAC):** Kitchen staff can view recipe ingredients and cooking instructions (`RECIPE_READ`), while sensitive financial costs, food cost %, and gross margin % are strictly restricted to Owners and Managers (`RECIPE_COST_READ`).
7. **PostgreSQL Layer 2 Row-Level Security (RLS) & Multi-Tenancy:** All recipe tables enforce PostgreSQL RLS policies (`recipe_histories`, `order_stock_deductions`) and Prisma Layer 1 tenant guards.

---

## 2. Database Schema & Architecture

### 2.1 Prisma Schema Enhancements
Three models were enhanced or introduced in `prisma/schema.prisma`:

```prisma
model Recipe {
  id                     String           @id @default(uuid()) @db.Uuid
  tenantId               String           @map("tenant_id") @db.Uuid
  outletId               String?          @map("outlet_id") @db.Uuid
  menuItemId             String?          @unique @map("menu_item_id") @db.Uuid
  name                   String           @db.VarChar(120)
  description            String?          @db.Text
  servingSize            String?          @map("serving_size") @db.VarChar(60)
  yieldServings          Decimal          @default(1) @map("yield_servings") @db.Decimal(10, 3)
  prepInstructions       String?          @map("prep_instructions") @db.Text
  isSubRecipe            Boolean          @default(false) @map("is_sub_recipe")
  isActive               Boolean          @default(true) @map("is_active")
  version                Int              @default(1)
  createdAt              DateTime         @default(now()) @map("created_at")
  updatedAt              DateTime         @updatedAt @map("updated_at")

  tenant                 Tenant           @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  outlet                 Outlet?          @relation(fields: [outletId], references: [id], onDelete: SetNull)
  menuItem               MenuItem?        @relation(fields: [menuItemId], references: [id], onDelete: SetNull)
  items                  RecipeItem[]     @relation("RecipeItems")
  parentRecipeItems      RecipeItem[]     @relation("SubRecipeItems")
  history                RecipeHistory[]

  @@index([tenantId, outletId])
  @@index([tenantId, isSubRecipe, isActive])
  @@map("recipes")
}

model RecipeItem {
  id              String         @id @default(uuid()) @db.Uuid
  tenantId        String         @map("tenant_id") @db.Uuid
  recipeId        String         @map("recipe_id") @db.Uuid
  inventoryItemId String?        @map("inventory_item_id") @db.Uuid
  subRecipeId     String?        @map("sub_recipe_id") @db.Uuid
  quantity        Decimal        @db.Decimal(10, 3)
  unit            InventoryUnit
  wastePercentage Decimal        @default(0) @map("waste_percentage") @db.Decimal(5, 2)
  notes           String?        @db.VarChar(120)
  sortOrder       Int            @default(0) @map("sort_order")

  tenant          Tenant         @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  recipe          Recipe         @relation("RecipeItems", fields: [recipeId], references: [id], onDelete: Cascade)
  inventoryItem   InventoryItem? @relation(fields: [inventoryItemId], references: [id], onDelete: SetNull)
  subRecipe       Recipe?        @relation("SubRecipeItems", fields: [subRecipeId], references: [id], onDelete: Restrict)

  @@index([recipeId, sortOrder])
  @@index([inventoryItemId])
  @@index([subRecipeId])
  @@map("recipe_items")
}

model RecipeHistory {
  id                    String      @id @default(uuid()) @db.Uuid
  tenantId              String      @map("tenant_id") @db.Uuid
  recipeId              String      @map("recipe_id") @db.Uuid
  version               Int
  snapshotJson          Json        @map("snapshot_json")
  totalCostPaise        Int         @map("total_cost_paise")
  costPerServingPaise   Int         @map("cost_per_serving_paise")
  changedByMembershipId String?     @map("changed_by_membership_id") @db.Uuid
  reason                String?     @db.VarChar(255)
  createdAt             DateTime    @default(now()) @map("created_at")

  tenant                Tenant      @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  recipe                Recipe      @relation(fields: [recipeId], references: [id], onDelete: Cascade)
  changedByMembership   Membership? @relation(fields: [changedByMembershipId], references: [id], onDelete: SetNull)

  @@index([tenantId, recipeId, version])
  @@map("recipe_histories")
}

model OrderStockDeduction {
  id                     String               @id @default(uuid()) @db.Uuid
  tenantId               String               @map("tenant_id") @db.Uuid
  outletId               String               @map("outlet_id") @db.Uuid
  orderId                String               @unique @map("order_id") @db.Uuid
  status                 StockDeductionStatus @default(DEDUCTED)
  totalCostPaise         Int                  @default(0) @map("total_cost_paise")
  itemsJson              Json                 @map("items_json")
  deductedByMembershipId String?              @map("deducted_by_membership_id") @db.Uuid
  reversedByMembershipId String?              @map("reversed_by_membership_id") @db.Uuid
  reversalReason         String?              @map("reversal_reason") @db.VarChar(255)
  deductedAt             DateTime             @default(now()) @map("deducted_at")
  reversedAt             DateTime?            @map("reversed_at")

  tenant                 Tenant               @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  outlet                 Outlet               @relation(fields: [outletId], references: [id], onDelete: Cascade)
  order                  Order                @relation(fields: [orderId], references: [id], onDelete: Cascade)

  @@index([tenantId, outletId, status])
  @@map("order_stock_deductions")
}
```

### 2.2 PostgreSQL Layer 2 Row-Level Security (RLS)
The migration `20261118000200_recipes_and_food_costing` added RLS protection to `recipes`, `recipe_items`, `recipe_histories`, and `order_stock_deductions`. In `prisma/rls-policies.sql`:

```sql
ALTER TABLE "recipes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recipe_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recipe_histories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order_stock_deductions" ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_recipes ON "recipes"
  FOR ALL
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
```

---

## 3. Financial Engineering & Costing Formulas

### 3.1 Unit Conversion & Waste-Adjusted Effective Base Quantity
When a chef uses 200 grams of paneer in a recipe, but the inventory purchasing unit is Kilograms, AutoNex converts the units and accounts for preparation trim/peel waste:

$$\text{Raw Base Quantity} = \text{convertInventoryUnit}(\text{Quantity}, \text{RecipeUnit}, \text{BaseUnit})$$

$$\text{Effective Base Quantity} = \text{Raw Base Quantity} \times \left(1 + \frac{\text{Waste Percentage}}{100}\right)$$

$$\text{Line Cost Paise} = \text{round}\left(\text{Effective Base Quantity} \times \text{Unit Cost Paise}\right)$$

### 3.2 Recipe Food Cost & Margin Metrics
For a dish yielding $Y$ servings with menu price $P_{\text{paise}}$:

1. **Total Recipe Cost:**
   $$\text{Total Cost Paise} = \sum_{i=1}^{N} \text{Line Cost Paise}_i$$

2. **Cost per Serving:**
   $$\text{Cost Per Serving Paise} = \text{round}\left(\frac{\text{Total Cost Paise}}{Y}\right)$$

3. **Gross Profit per Serving:**
   $$\text{Gross Profit Paise} = P_{\text{paise}} - \text{Cost Per Serving Paise}$$

4. **Food Cost Percentage:**
   $$\text{Food Cost \%} = \frac{\text{Cost Per Serving Paise}}{P_{\text{paise}}} \times 100$$

5. **Gross Margin Percentage:**
   $$\text{Gross Margin \%} = \frac{\text{Gross Profit Paise}}{P_{\text{paise}}} \times 100 = 100\% - \text{Food Cost \%}$$

6. **Target Price Calculator:**
   $$P_{\text{target}} = \frac{\text{Cost Per Serving}}{\text{Target Food Cost \%} / 100}$$

### 3.3 Health Benchmarks

| Tier | Food Cost % | Gross Margin % | Status |
| :--- | :--- | :--- | :--- |
| **OPTIMAL** | $\le 30\%$ | $\ge 70\%$ | Healthy restaurant margin; strong contribution to overheads |
| **MODERATE** | $31\% - 35\%$ | $65\% - 69\%$ | Standard casual dining range; acceptable for high-volume items |
| **HIGH** | $36\% - 45\%$ | $55\% - 64\%$ | Action recommended: audit portions or review vendor pricing |
| **CRITICAL** | $> 45\%$ | $< 55\%$ | Critical alert: dish is eroding profitability; immediate price or portion adjustment required |

---

## 4. Controlled Inventory Deduction & Reversal Workflow

To protect restaurant live stock from accidental or uncontrolled deductions, AutoNex enforces a strict workflow:

```
[Customer / Waiter Places Order]
               │
               ▼
   [Kitchen KDS Prepares Food]
               │
               ▼
[Order Consumption Simulator / Preview]
    ├── Validates active recipe for each item
    ├── Applies portion multipliers (Order Qty / Yield Servings)
    ├── Converts units into outlet inventory units
    └── Compares required quantities vs Live Outlet Stock
               │
               ├─────────────────────────────────────────┐
               ▼                                         ▼
   [Stock Sufficient (Green)]             [Stock Deficit Alert (Red)]
               │                                         │
               ▼                                         ▼
[Execute Controlled Stock Deduction]         [Manual Chef Override Option]
    ├── Atomic DB Transaction
    ├── Decrements OutletStock.currentQuantity
    ├── Creates StockMovementType.CONSUMPTION records
    └── Upserts OrderStockDeduction (@unique orderId)
               │
               ▼
   [Order Cancelled by Guest?]
               │
               ▼
[Execute Stock Reversal Workflow]
    ├── Validates active OrderStockDeduction (status: DEDUCTED)
    ├── Restores exact quantities to OutletStock.currentQuantity
    ├── Creates StockMovementType.ADDITION records with audit reason
    └── Updates OrderStockDeduction status to REVERSED
```

**Idempotency Guarantee:** Attempting to deduct stock twice for the same order is strictly rejected with `HTTP 409 ConflictException` (`ORDER_ALREADY_DEDUCTED`).

---

## 5. Role-Based Access Control (RBAC) & Permissions

In restaurant operations, confidentiality between kitchen staff and business ownership is paramount:

| Permission | Owner | Manager | Cashier | Waiter | Kitchen | Purpose |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `RECIPE_READ` | Yes | Yes | No | No | Yes | View recipe ingredients, yields, and cooking preparation instructions |
| `RECIPE_MANAGE` | Yes | Yes | No | No | No | Create, edit, archive versions, or delete recipes and prep batches |
| `RECIPE_COST_READ` | Yes | Yes | No | No | No | View raw ingredient purchase costs, cost per serving, gross profit, and margin % |

---

## 6. Frontend Web Experience (`/dashboard/recipes`)

The frontend at `apps/web/src/app/dashboard/recipes/page.tsx` integrates directly with the AutoNex design system:

1. **Executive KPI Strip:**
   - Menu Recipe Coverage (`totalRecipes / totalMenuItems` with percentage).
   - Average Food Cost % (with dynamic health badge: `OPTIMAL`, `MODERATE`, `HIGH`).
   - Sub-Recipes count (Batch gravies and prep bases).
   - Low-Margin Alerts (< 65% Gross Margin).
   - Highest Cost Recipe highlight.

2. **Tabbed Workspaces:**
   - **Dish Recipes:** Searchable and filterable table with category filter, quick filter buttons (`All`, `High Cost >35%`, `Low Margin <65%`), serving size, raw cost, selling price, gross profit, food cost %, gross margin %, and health badge.
   - **Sub-Recipes & Prep Batches:** Intermediate batch preparations (e.g. 5L Gravy Base, 10kg Dough) showing batch yields and cost per unit yield.
   - **Food Cost Matrix & Pricing Calculator:** Interactive tool to calculate target menu prices and additional profit per dish for low-margin items, accompanied by an educational guide on Gross vs Net profit.
   - **Order Consumption Simulator:** Input Order ID, view line-by-line ingredient consumption vs current stock, execute one-click idempotent deduction, and reverse on cancellation.

3. **Modals:**
   - **Recipe Builder:** Intuitive formulation modal with dynamic ingredient rows, real-time live costing preview card, unit conversion, waste % adjustment, and change reason logging.
   - **Recipe Version History:** Comprehensive audit trail displaying historical revisions, timestamps, staff name, and reason for change.
   - **Order Stock Reversal:** Cancellation confirmation modal capturing required reason for restoring inventory.

---

## 7. Verification & Automated Testing Evidence

### 7.1 Backend Unit Test Suite (`apps/api/test/recipes.service.spec.ts`)
14 out of 14 unit test cases passed with zero errors:

```
PASS test/recipes.service.spec.ts
  Recipes & Food Costing Service (Phase 9)
    Recipe Creation & Ingredient Costing
      √ 1. Successfully creates a recipe for a menu item with multiple ingredients (19 ms)
      √ 2. Prevents creating a duplicate recipe for the same menu item (43 ms)
      √ 3. Rejects recipe creation with foreign/unauthorized tenant menu item or ingredient (3 ms)
    Sub-Recipes (Prep Batches) & Circular Checks
      √ 4. Successfully creates a sub-recipe (Tomato Makhani Gravy batch) (3 ms)
      √ 5. Allows parent recipe to use sub-recipe and computes nested cost accurately (3 ms)
      √ 6. Rejects circular dependencies between sub-recipes (3 ms)
    Recipe Versioning & History
      √ 7. Updating recipe items increments version number and saves historical snapshot (3 ms)
      √ 8. Toggling recipe active state preserves version if items do not change (2 ms)
    Order Consumption Preview & Controlled Stock Deduction
      √ 9. Correctly previews order ingredient consumption and stock availability (3 ms)
      √ 10. Deducts inventory stock accurately with CONSUMPTION ledger movements (4 ms)
      √ 11. Idempotency: Rejects duplicate stock deduction on the same order (2 ms)
      √ 12. Reverses stock deduction upon order cancellation with ADDITION movements (2 ms)
      √ 13. Rejects stock reversal if order was never deducted or already reversed (6 ms)
    Dashboard Metrics & Food Cost Analytics
      √ 14. Computes comprehensive recipe dashboard metrics and identifies low margin dishes (4 ms)

Test Suites: 1 passed, 1 total
Tests:       14 passed, 14 total
```

### 7.2 Shared Math Library (`packages/shared/src/recipe-costing.spec.ts`)
All 6 mathematical verification tests passed with zero floating-point drift:

```
✔ 1. Accurately calculates ingredient line cost with unit conversion (KG to GRAM) (2.75ms)
✔ 2. Accounts for preparation waste percentage (e.g. 10% peeling/trim waste on onions) (0.47ms)
✔ 3. Accurately calculates full recipe cost, serving cost, gross profit and margins (2.82ms)
✔ 4. Handles multi-serving yield (e.g. 4-portion batch recipe) (0.66ms)
✔ 5. Correctly handles edge case of zero selling price (0.63ms)
✔ 6. Correctly maps food cost percentages to operational health tiers (0.65ms)
```

### 7.3 Full Monorepo Build & Suite Status
- **Turbo Build:** All 9 packages (`@autonex/types`, `@autonex/shared`, `@autonex/database`, `@autonex/permissions`, `@autonex/auth`, `@autonex/validation`, `@autonex/ui`, `@autonex/api`, `@autonex/web`) built cleanly (`Tasks: 9 successful, 9 total`).
- **Turbo Test:** All 16 automated test tasks passed cleanly (`Tasks: 16 successful, 16 total`, 141 tests in API suite).
- **Next.js Production Build:** 26 static routes generated cleanly with zero type or lint errors.
- **Server Health:** AutoNex API is listening on port 4000 (`/api/v1/health` responding `ok`), Next.js Web is ready on port 3000.

---

## 8. Summary of Files Changed & Created

| Path | Purpose |
| :--- | :--- |
| `prisma/schema.prisma` | Models: `Recipe`, `RecipeItem`, `RecipeHistory`, `OrderStockDeduction` |
| `prisma/migrations/20261118000200_recipes_and_food_costing/` | Non-destructive idempotent PostgreSQL migration with RLS policies |
| `prisma/rls-policies.sql` | RLS isolation rules for recipe histories & order stock deductions |
| `packages/permissions/src/index.ts` | Permissions: `RECIPE_READ`, `RECIPE_MANAGE`, `RECIPE_COST_READ` & role mappings |
| `packages/shared/src/enums.ts` | `StockDeductionStatus` enum and error codes |
| `packages/shared/src/recipe-costing.ts` | Mathematical costing algorithms with 4-decimal precision rounding |
| `packages/shared/src/recipe-costing.spec.ts` | Automated unit tests for costing math |
| `packages/types/src/index.ts` | DTO interfaces for recipes, costing, history, and consumption preview |
| `packages/database/src/tenant-guard.ts` | Tenant scoping registrations for recipe models |
| `apps/api/src/common/prisma/prisma.service.ts` | Delegating Prisma model getters and transaction helpers |
| `apps/api/src/modules/recipes/dto/recipe.dto.ts` | Request validation DTOs with `class-validator` |
| `apps/api/src/modules/recipes/recipes.service.ts` | Core service handling CRUD, recursive costing, and stock deduction |
| `apps/api/src/modules/recipes/recipes.controller.ts` | 11 REST API endpoints with RBAC route decorators |
| `apps/api/src/modules/recipes/recipes.module.ts` | Module encapsulation and provider registration |
| `apps/api/src/app.module.ts` | Global registration of `RecipesModule` |
| `apps/api/test/recipes.service.spec.ts` | 14 comprehensive backend test cases |
| `apps/web/src/lib/api-client.ts` | Client API wrappers and exported DTO types |
| `apps/web/src/components/dashboard-shell.tsx` | Added `Recipes & Costing` navigation item to Operations sidebar |
| `apps/web/src/app/dashboard/recipes/page.tsx` | Full production frontend dashboard and interactive modals |
| `AUTONEX_RECIPE_FOOD_COSTING_REPORT.md` | Complete implementation and architectural documentation |

---

## 9. Next Recommendations (Purchase Orders & Supplier Management)

With Recipes and Food Costing operational, the recommended next phase in the ERP roadmap is **Phase 10: Purchase Orders, Vendors & Goods Received Notes (GRN)**:
1. **Vendor Master:** Register food suppliers, payment terms, contact details, and supplier-specific ingredient SKUs.
2. **Purchase Order (PO) Workflow:** Automatically generate recommended PO quantities when recipe consumption causes stock to breach `minStockLevel`.
3. **Goods Received Note (GRN):** Three-way matching between Purchase Order, delivery invoice, and received physical quantities, automatically updating `OutletStock.avgCostPaise` and reflecting in live dish food costs.

