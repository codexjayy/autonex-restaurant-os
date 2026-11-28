# AutoNex Restaurant OS — Phase 2, Step 1: Menu Management + Table QR Audit & PRD Alignment Report

**Audit Date:** 2026-11-29  
**Phase / Step:** Phase 2 — Menu Management + QR Generation / Step 1 — Audit & PRD Alignment (Audit Only)  
**Source of Truth:** `prd.md`, `plan.md` (Phase 2), `architecture.md`, `docs/audit/PHASE_1_STEP_1_AUDIT_REPORT.md` through `PHASE_1_STEP_6_STAFF_ROLE_MANAGEMENT_REPORT.md`

---

## 1. Executive Summary

While the backend `menus` and `tables` modules (`apps/api/src/modules/menus/` and `apps/api/src/modules/tables/`), Prisma schemas (`categories`, `menu_items`, `modifier_groups`, `modifier_options`, `restaurant_tables`, `table_qr_tokens`), and PostgreSQL RLS policies already exist in the baseline codebase, this audit uncovered **critical frontend disconnects, security/subscription guard bypasses, and RLS gaps** that prevent Phase 2 from being production-ready against `prd.md` and `plan.md`:

1. **`/dashboard/menu` (`apps/web/src/app/dashboard/menu/page.tsx`) is a hardcoded static mock** using `INITIAL_CATEGORIES` / `INITIAL_ITEMS`, lacks `DashboardShell` (no ORDINO sidebar, auth guard, or outlet switcher), lacks category CRUD, Half/Full variant/modifier editing, and image upload, and uses incompatible DTO property names (`pricePaise`/`isAvailable`/`station` vs `basePricePaise`/`inStock`/`kitchenStation`).
2. **Subscription Lock Bypass (`@AllowPendingTenant()` on `MenusController` & `TablesController`):** Combined with `TenantStatusGuard` (`if (!isReadOnlyRequest && !allowDuringLock && !allowPending)`), placing `@AllowPendingTenant()` at class level allows `LOCKED` (expired subscription) tenants to mutate menus, upload images, edit tables, and rotate QRs.
3. **Zero `@RequirePermissions(...)` Enforcement:** Both `MenusController` and `TablesController` omit `@RequirePermissions(Permissions.MENU_READ/MENU_WRITE/TABLE_READ/TABLE_WRITE/TABLE_OPERATIONS)`, bypassing `PermissionsGuard`.
4. **`TableOperationsService` (`transferTable` / `mergeTables`) RLS Bypass & FK Bug:** `table-operations.service.ts` queries `this.prisma.*` directly instead of `this.prisma.runInTenantTx(...)`, accepts unvalidated `@Body() dto: any` (with client `dto.outletId` fallback), and passes `staffMembershipId` into `AuditLog.actorUserId` (FK to `users.id`).
5. **Stock & Channel Enforcement Mismatch:** While `OrderingService` (QR Dine-In) properly enforces `inStock = false` -> `409 Conflict` (`OUT_OF_STOCK`), `ChannelsService.directOnlineCheckout` ignores `inStock`/`outletId`, and `CounterTakeawayService`/`DirectDeliveryService` ignore `inStock`.

---

## 2. Existing Implementation Inventory

### 2.1 Menu Management (`menus`)

- **Backend:** `apps/api/src/modules/menus/` — `menus.module.ts`, `menus.controller.ts` (`MenusController`), `menus.service.ts` (`MenusService`), `media.service.ts` (`MediaService`), `dto/category.dto.ts`, `dto/menu-item.dto.ts`, `dto/presign-image.dto.ts`, `dto/stock-toggle.dto.ts`.
- **Frontend:**
  - `apps/web/src/app/dashboard/menu/page.tsx` (`MenuEditorPage` — **mock data only**)
  - `apps/web/src/features/menu/` (`index.ts`, `types/menu.types.ts`, `components/menu-item-table.tsx`, `components/menu-item-dialog.tsx`)
  - `apps/web/src/lib/api-client.ts` (defines `MenuItemDto`, `MenuCategoryDto`, `ModifierGroupDto`, `ModifierOptionDto`, `PublicQrResponse`, **no menu/category/image API client functions**)
  - Consumers: `apps/web/src/app/t/[token]/page.tsx`, `apps/web/src/components/menu-item-customizer-modal.tsx`, `apps/web/src/components/dietary-badge.tsx`, `apps/web/src/app/order/page.tsx` (also mock `SAMPLE_MENU`).
- **Tests:** `apps/api/test/menus.service.spec.ts` (unit tests with mocked Prisma), `apps/api/test/ordering.service.spec.ts` (stock rejection tests).

### 2.2 Table Floor Setup & QR Generation (`tables`)

- **Backend:** `apps/api/src/modules/tables/` — `tables.module.ts`, `tables.controller.ts` (`TablesController`), `public-qr.controller.ts` (`PublicQrController`), `tables.service.ts` (`TablesService`), `qr-pdf.service.ts` (`QrPdfService`), `table-operations.service.ts` (`TableOperationsService`), `dto/table.dto.ts`.
- **Crypto & Guards:** `packages/auth/src/index.ts` (`generateQrToken`, `encryptQrToken`, `decryptQrToken`, `sha256Hex`), `apps/api/src/common/config/env.validation.ts` (`QR_SIGNING_SECRET`, `APP_URL`, `MENU_APP_URL`).
- **Frontend:**
  - `apps/web/src/app/dashboard/tables/page.tsx` (`TablesAndQrPage`, `generateStickerPngDataUrl`, `handlePrintQr`)
  - `apps/web/src/lib/api-client.ts` (`TableDto`, `downloadProtectedPdf`, `assignTableWaiter`)
  - `apps/web/src/app/t/[token]/page.tsx`, `apps/web/src/app/dashboard/floor/page.tsx`.
- **Tests:** `apps/api/test/tables-qr.spec.ts`, `apps/api/test/table-operations.spec.ts`, `apps/api/test/waiter-table-assignment.spec.ts`.

---

## 3. API Inventory

All staff endpoints are mounted under global prefix `/api/v1` with global `ThrottlerGuard`, `JwtAuthGuard`, `RolesGuard`, `PermissionsGuard`, `TenantStatusGuard`, and `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.

### 3.1 `MenusController` (`apps/api/src/modules/menus/menus.controller.ts`)

_Class-level `@AllowPendingTenant()`. Zero `@RequirePermissions(...)` decorators._

| Method   | Path                                       | Handler                     | `@Roles`                                   | Notes / Audit Finding                                            |
| :------- | :----------------------------------------- | :-------------------------- | :----------------------------------------- | :--------------------------------------------------------------- |
| `GET`    | `/api/v1/menus`                            | `getFullMenu`               | `OWNER, MANAGER, CASHIER, WAITER, KITCHEN` | Reads active/inactive categories & items for outlet              |
| `GET`    | `/api/v1/menus/categories`                 | `listCategories`            | `OWNER, MANAGER, CASHIER, WAITER, KITCHEN` | Lists categories ordered by `sortOrder, name`                    |
| `POST`   | `/api/v1/menus/categories`                 | `createCategory`            | `OWNER, MANAGER`                           | Emits `AuditLog` + `menu.updated`; lacks `@RequirePermissions`   |
| `PATCH`  | `/api/v1/menus/categories/reorder`         | `reorderCategories`         | `OWNER, MANAGER`                           | Updates `sortOrder`; missing `AuditLog` & `menu.updated`         |
| `PATCH`  | `/api/v1/menus/categories/:id`             | `updateCategory`            | `OWNER, MANAGER`                           | Updates category; missing `AuditLog` & `menu.updated`            |
| `DELETE` | `/api/v1/menus/categories/:id`             | `deleteCategory`            | `OWNER, MANAGER`                           | Blocks if items exist (`409`); missing `AuditLog`                |
| `POST`   | `/api/v1/menus/items`                      | `createMenuItem`            | `OWNER, MANAGER`                           | Server-side paise + modifier cardinality check                   |
| `PATCH`  | `/api/v1/menus/items/:id`                  | `updateMenuItem`            | `OWNER, MANAGER`                           | Deletes & recreates `modifierGroups` (regenerates option UUIDs)  |
| `PATCH`  | `/api/v1/menus/items/:id/stock`            | `toggleItemStock`           | `OWNER, MANAGER, KITCHEN`                  | Instant `inStock` toggle + `AuditLog` + `menu.updated`           |
| `PATCH`  | `/api/v1/menus/modifier-options/:id/stock` | `toggleModifierOptionStock` | `OWNER, MANAGER, KITCHEN`                  | Variant/option stock toggle; missing `AuditLog` & `menu.updated` |
| `DELETE` | `/api/v1/menus/items/:id`                  | `deleteMenuItem`            | `OWNER, MANAGER`                           | Soft-archives if ordered, else deletes; missing `AuditLog`       |
| `POST`   | `/api/v1/menus/images/presign`             | `presignImage`              | `OWNER, MANAGER`                           | Bypasses WebP compression in `s3` mode; `null` in `local` mode   |
| `POST`   | `/api/v1/menus/images/upload`              | `uploadImage`               | `OWNER, MANAGER`                           | Compresses to `<= 800x800` WebP via `sharp` (max 5MB)            |

### 3.2 `TablesController` & `PublicQrController` (`apps/api/src/modules/tables/`)

_Class-level `@AllowPendingTenant()` on `TablesController`. Zero `@RequirePermissions(...)` decorators._

| Method   | Path                               | Handler               | `@Roles` / Auth                   | Notes / Audit Finding                                                 |
| :------- | :--------------------------------- | :-------------------- | :-------------------------------- | :-------------------------------------------------------------------- |
| `GET`    | `/api/v1/tables`                   | `listTables`          | `OWNER, MANAGER, CASHIER, WAITER` | Natural sort, active QR & assigned waiter                             |
| `POST`   | `/api/v1/tables`                   | `createTable`         | `OWNER, MANAGER`                  | Issues QR v1; does not check `Plan.maxTables`                         |
| `GET`    | `/api/v1/tables/qr-pdf/bulk`       | `downloadBulkQrPdf`   | `OWNER, MANAGER`                  | Bulk 6-up A4 PDF (`application/pdf`, `Cache-Control: no-store`)       |
| `PATCH`  | `/api/v1/tables/:id`               | `updateTable`         | `OWNER, MANAGER`                  | Missing outlet check on `assignedWaiterId`                            |
| `PATCH`  | `/api/v1/tables/:id/assign-waiter` | `assignWaiter`        | `OWNER, MANAGER, WAITER`          | Checks active membership in outlet                                    |
| `POST`   | `/api/v1/tables/:id/rotate-qr`     | `rotateQrToken`       | `OWNER, MANAGER`                  | Revokes active QR, increments `qrVersion`, creates new QR             |
| `POST`   | `/api/v1/tables/:id/revoke-qr`     | `revokeQrToken`       | `OWNER, MANAGER`                  | Revokes active QR; no UI trigger on `/dashboard/tables`               |
| `GET`    | `/api/v1/tables/:id/qr-pdf`        | `downloadSingleQrPdf` | `OWNER, MANAGER`                  | Single printable table PDF tent card                                  |
| `DELETE` | `/api/v1/tables/:id`               | `deleteTable`         | `OWNER, MANAGER`                  | Blocks active sessions / falls back to soft deactivate on FK          |
| `POST`   | `/api/v1/tables/transfer`          | `transferTable`       | `OWNER, MANAGER, CASHIER, WAITER` | `@Body() dto: any`, bypasses RLS (`runInTenantTx`), `AuditLog` FK bug |
| `POST`   | `/api/v1/tables/merge`             | `mergeTables`         | `OWNER, MANAGER, CASHIER, WAITER` | `@Body() dto: any`, bypasses RLS, `managerPin` unchecked, non-atomic  |
| `GET`    | `/api/v1/public/qr/:token`         | `resolveQr`           | `@Public()`, `@Throttle(30/60s)`  | Calls `resolve_qr_token_hash` SECURITY DEFINER SQL function           |

---

## 4. Database Inventory

### 4.1 Schema Models & Constraints (`prisma/schema.prisma`, `prisma/migrations/20261111000100_phase2_menu_and_qr/migration.sql`)

- **`categories` (`Category`, L771–790):** `id`, `tenant_id`, `outlet_id`, `name`, `description`, `sort_order`, `is_active`, `translations_json`. Unique `(tenant_id, outlet_id, name)`; Index `(tenant_id, outlet_id, is_active, sort_order)`.
- **`menu_items` (`MenuItem`, L792–829):** `id`, `tenant_id`, `outlet_id`, `category_id` (`ON DELETE RESTRICT`), `name`, `description`, `dietary_type` (`VEG | NON_VEG | EGG`), `base_price_paise` (`CHECK >= 0`), `original_price_paise`, `prep_time_minutes`, `kitchen_station`, `gst_rate_bps`, `tax_mode`, `image_url`, `in_stock`, `is_active`, merchandising flags (`is_bestseller`, `is_chef_special`, `is_recommended`, `is_today_special`), `allergens`, `sort_order`, `translations_json`. Index `(tenant_id, outlet_id, category_id, is_active, in_stock, sort_order)`.
- **`modifier_groups` (`ModifierGroup`, L831–849):** `id`, `tenant_id`, `menu_item_id` (`ON DELETE CASCADE`), `name`, `selection_type`, `is_required`, `min_select`, `max_select`, `sort_order`, `translations_json`. Index `(tenant_id, menu_item_id, sort_order)`.
- **`modifier_options` (`ModifierOption`, L851–867):** `id`, `tenant_id`, `modifier_group_id` (`ON DELETE CASCADE`), `name`, `price_delta_paise`, `in_stock`, `is_default`, `sort_order`, `translations_json`. Index `(tenant_id, modifier_group_id, sort_order)`.
- **`restaurant_tables` (`RestaurantTable`, L869–897):** `id`, `tenant_id`, `outlet_id`, `table_number`, `label`, `floor_section`, `capacity` (`CHECK > 0`), `status` (`AVAILABLE | OCCUPIED | RESERVED | BILL_REQUESTED`), `is_active`, `assigned_waiter_id` (`FK -> memberships.id`). Unique `(tenant_id, outlet_id, table_number)`; Indexes `(tenant_id, outlet_id, status, is_active)` and `(tenant_id, outlet_id, assigned_waiter_id)`.
- **`table_qr_tokens` (`TableQrToken`, L899–919):** `id`, `tenant_id`, `outlet_id`, `table_id` (`ON DELETE CASCADE`), `token_hash` (unique), `token_enc`, `qr_version`, `is_active`, `expires_at`, `revoked_at`. Indexes `(table_id, is_active)`, `(tenant_id, outlet_id, table_id)`, plus partial unique index `uq_active_qr_per_table ON table_qr_tokens (table_id) WHERE is_active = true AND revoked_at IS NULL`.

### 4.2 RLS & Security Definer Verification

- All 6 Phase 2 tables (`categories`, `menu_items`, `modifier_groups`, `modifier_options`, `restaurant_tables`, `table_qr_tokens`) are in `strict_tenant_tables` (`prisma/rls-policies.sql:86-91`) with `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` for `autonex_app`, and are registered in `TENANT_SCOPED_MODELS` (`packages/database/src/tenant-guard.ts`).
- `resolve_qr_token_hash(p_token_hash TEXT)` (`20261111000600_phase7_super_admin_and_subscriptions/migration.sql:139-188`) is `SECURITY DEFINER` with `SET search_path = public, pg_temp` and validates token activity, expiry, active table/outlet, and allowed tenant statuses.

---

## 5. Menu Module Audit (`prd.md` & `plan.md` Phase 2)

- **Categories:** Backend CRUD + reorder works cleanly (`MenusService`), though `updateCategory`, `reorderCategories`, and `deleteCategory` omit `AuditLog`/`menu.updated`. Frontend has **no category UI**.
- **Dish Listing & Dietary Classification:** Backend returns nested categories/items/modifiers in integer paise and supports `VEG` / `NON_VEG` / `EGG`. Public QR menu (`/t/[token]`) renders live DB menu with Veg filter. Dashboard `/dashboard/menu` displays hardcoded `INITIAL_ITEMS` (`pricePaise`/`isAvailable`/`station`) and never queries `/api/v1/menus`.
- **Half / Full Variants & Prep Notes:** Supported in backend via `ModifierGroup` / `ModifierOption` and normalized paise validation, and in QR customer modal (`MenuItemCustomizerModal`). Missing from Dashboard Menu UI. Calling `updateMenuItem` with `modifierGroups` deletes and recreates modifier groups, changing option UUIDs mid-service.
- **In Stock / Out of Stock:** `PATCH /menus/items/:id/stock` and `PATCH /menus/modifier-options/:id/stock` work in backend and immediately block QR dine-in orders (`OrderingService.executePlaceOrderTx` throws `409 OUT_OF_STOCK`). However, `/dashboard/menu` toggles local React state only; `ChannelsService.directOnlineCheckout` omits `inStock` check (and `outletId` filter); `CounterTakeawayService` / `DirectDeliveryService` omit `inStock` check.
- **Image Upload & WebP Compression:** `POST /menus/images/upload` (`MediaService`) validates magic bytes via `sharp`, auto-rotates EXIF, resizes `<= 800x800`, and converts to `image/webp` (`quality: 82`). Conversely, `POST /menus/images/presign` in `s3` mode issues a raw `.jpg`/`.png` PUT URL bypassing WebP compression, and in `local` mode returns `null` URLs. Dashboard UI lacks any image upload flow.

---

## 6. Table & QR Module Audit (`prd.md` & `plan.md` Phase 2)

- **Table Creation, Naming & Numbering:** `TablesService` enforces unique `tableNumber` per outlet (case-insensitive pre-check + `P2002` catch), natural sorting, capacity `1–50`, optional `label` & `floorSection`, and `TableQrToken` v1 issuance on creation. `Plan.maxTables` quota is not checked.
- **Table Status:** `prd.md` §4 specifies `Available`, `Occupied`, `Bill Requested`. Schema/DTOs add `RESERVED` and allow `createTable`/`updateTable` to set `OCCUPIED` without a dining session. Frontend `/dashboard/tables` only toggles `isActive` (`Active`/`Inactive`) and never displays live `table.status` (`AVAILABLE`, `OCCUPIED`, `BILL_REQUESTED`).
- **QR Token Architecture:** Instead of HMAC-signing `(tenant_id + table_id + qr_version)` in plaintext (`plan.md:55`), `packages/auth` generates a 32-byte random opaque token, hashes with SHA-256 (`token_hash`), and stores AES-256-GCM encrypted `token_enc` (`QR_SIGNING_SECRET`). This avoids leaking `tenant_id` / `table_id` in printed QR URLs (`${appUrl}/t/${rawToken}`).
- **Validation & Rotation:** `rotateQrToken` atomically revokes prior tokens, increments `qrVersion`, and issues a new token; `resolve_qr_token_hash` immediately rejects rotated/revoked tokens. Frontend `/dashboard/tables` lacks a Revoke button and shows disabled controls when a table's QR is revoked (`"QR Revoked"`).
- **Printable QR Sheet:** Backend `QrPdfService` generates single tent-card PDFs (`GET /tables/:id/qr-pdf`) and 6-per-page A4 bulk PDFs (`GET /tables/qr-pdf/bulk`). Frontend `/dashboard/tables` supports client PNG sticker download and print, but `downloadProtectedPdf` (`api-client.ts:849-866`) omits the `x-outlet-id` header (breaking multi-outlet PDF exports), bulk PDF cards omit the ORDINO branding footer, and `handlePrintQr` uses `iframe.onload` after synchronous `doc.write`/`doc.close`.

---

## 7. PRD Compliance Matrix

| Requirement (`prd.md` / `plan.md` Phase 2)                 | Status Classification                                          | Evidence & Gap Notes                                                                                                                                                          |
| :--------------------------------------------------------- | :------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Digital Menu Categories & Dish CRUD (Backend)              | **Implemented and verified**                                   | `MenusService`, `menus.service.spec.ts` (minor audit-log/JsonNull/modifier-UUID issues)                                                                                       |
| Digital Menu Manager UI (`/dashboard/menu`)                | **Broken / Missing**                                           | Hardcoded mock state (`INITIAL_ITEMS`), missing `DashboardShell`, category CRUD, Half/Full variants UI, image upload UI                                                       |
| Veg / Non-Veg / Egg classification                         | **Implemented and verified**                                   | Schema `DietaryType`, backend DTOs, `DietaryBadge`, `/t/[token]` filter                                                                                                       |
| Half / Full variants & Prep notes                          | **Implemented but needs correction**                           | Backend `ModifierGroup`/`ModifierOption` + `/t/[token]` work; missing in `/dashboard/menu`; `updateMenuItem` regenerates option UUIDs                                         |
| Instant `In Stock / Out of Stock` blocking QR orders       | **Implemented and verified** (QR) / **Security risk** (Direct) | Works on `POST /public/qr/:token/orders`; missing in `ChannelsService.directOnlineCheckout`, `CounterTakeawayService`, `DirectDeliveryService`, and `/dashboard/menu`         |
| Menu image upload + WebP compression                       | **Implemented but needs correction**                           | Works on `POST /menus/images/upload` (`sharp` WebP); bypassed by `POST /menus/images/presign` in S3 mode; no UI                                                               |
| Table CRUD, natural sorting, opaque QR issuance & rotation | **Implemented and verified**                                   | `TablesService`, `PublicQrController`, `tables-qr.spec.ts`                                                                                                                    |
| Printable QR Sheet (Single/Bulk PDF & Sticker PNG)         | **Implemented but needs correction**                           | Works for default outlet; `downloadProtectedPdf` misses `x-outlet-id`; bulk PDF missing ORDINO footer; no UI recovery for revoked QR                                          |
| Table Transfer / Merge (`TableOperationsService`)          | **Security risk / Broken**                                     | Bypasses `runInTenantTx`/RLS, accepts `@Body() dto: any`, writes `membershipId` to `AuditLog.actorUserId` (FK crash), unchecked `managerPin`                                  |
| RBAC Permissions & `LOCKED` Subscription Isolation         | **Security risk**                                              | `@AllowPendingTenant()` on controllers allows `LOCKED` mutations; zero `@RequirePermissions(...)`; `UpdateTableDto.assignedWaiterId` unvalidated                              |
| Direct Online Ordering page (`/order`)                     | **Outdated or conflicting with PRD**                           | `prd.md` §5 excludes direct delivery/aggregators; `/order/page.tsx` uses hardcoded `SAMPLE_MENU`; `ChannelsService.exportMenuCatalog` queries invalid Prisma relation `items` |

---

## 8. Security Findings

1. **[HIGH] Subscription Lock Write Bypass (`menus.controller.ts:29`, `tables.controller.ts:24`, `tenant-status.guard.ts:92`):** Class-level `@AllowPendingTenant()` on both controllers causes `TenantStatusGuard` (`if (!isReadOnlyRequest && !allowDuringLock && !allowPending)`) to permit write mutations (`POST`, `PATCH`, `DELETE`) when `tenantStatus === TenantStatus.LOCKED`.
2. **[HIGH] RLS & Tenant-Guard Bypass + Unvalidated Input in `TableOperationsService` (`tables.controller.ts:115-141`, `table-operations.service.ts:70-133, 228-292`):** Uses `this.prisma.*` / `$transaction` instead of `this.prisma.runInTenantTx(...)`, accepts `@Body() dto: any` with client-supplied `outletId`, skips `managerPin` check on `mergeTables`, and writes `staffMembershipId` into `AuditLog.actorUserId` (`users.id` FK).
3. **[HIGH] Cross-Outlet `assignedWaiterId` Assignment (`tables.service.ts:368-370`, `table.dto.ts:79-87`):** `updateTable` allows setting `assignedWaiterId` (`@IsString()` without `@IsUUID()`) without verifying the membership belongs to the active tenant/outlet.
4. **[HIGH] Public Direct Checkout Price-0 & Unscoped Item Vulnerability (`channels.service.ts:659-680`):** `@Public()` endpoint `directOnlineCheckout` omits `outletId`/`inStock` checks and falls back `found?.basePricePaise ?? 0`.
5. **[MEDIUM] Missing `@RequirePermissions(...)` (`menus.controller.ts`, `tables.controller.ts`):** Routes enforce `@Roles(...)` only; `Permissions.MENU_READ/MENU_WRITE/TABLE_READ/TABLE_WRITE/TABLE_OPERATIONS` are unused on endpoints.
6. **[LOW] Unvalidated `translationsJson` & External `imageUrl` (`category.dto.ts`, `menu-item.dto.ts`):** `translationsJson` lacks `@IsObject()`, and `imageUrl` allows arbitrary third-party URLs rather than uploaded/CDN or validated URLs.

---

## 9. Missing Functionality & Required Fixes

### Missing Functionality

- **Live `/dashboard/menu` Manager (`apps/web`):** Wrap in `DashboardShell` (preserving ORDINO branding & `Inter` typography), connect to `/api/v1/menus/*` via `api-client.ts`, and implement Category CRUD/reorder, Dish CRUD aligned with `MenuItemDto` (`basePricePaise`, `inStock`, `kitchenStation`), Half/Full `ModifierGroup`/`ModifierOption` editor + option stock toggle, and WebP image upload UI.
- **Revoked QR Recovery & Table Status Visibility (`apps/web/src/app/dashboard/tables/page.tsx`):** Add Revoke QR + Regenerate QR actions when `activeQr` is null, display live `table.status` (`Available`, `Occupied`, `Bill Requested`), and pass `x-outlet-id` in `downloadProtectedPdf`.

### Required Fixes

1. Replace class-level `@AllowPendingTenant()` on `MenusController` & `TablesController` with method-level onboarding-only exemptions (or separate `ALLOW_PENDING_TENANT` from `LOCKED` check in `TenantStatusGuard`) and add `@RequirePermissions(...)` to every route.
2. Refactor `TableOperationsService` (`transferTable`/`mergeTables`) to run inside `this.prisma.runInTenantTx(...)`, add class-validator DTOs (`@IsUUID()`), derive `outletId` and `userId` strictly from `principal`, verify `managerPin` when required, and make `mergeTables` fully atomic.
3. Validate `UpdateTableDto.assignedWaiterId` (`@IsUUID()`) and verify active outlet membership inside `TablesService.updateTable`.
4. Align `media.service.ts` so uploaded images always pass through `sharp` WebP compression (or disable un-transcoded raw `presign` S3 URLs until post-upload transcoding exists), fix `Prisma.JsonNull` handling & `@IsObject()` on `translationsJson`, and preserve modifier option IDs when editing items where possible.
5. Fix `downloadProtectedPdf` (`x-outlet-id` header), bulk QR PDF ORDINO footer, and synchronous print handler in `/dashboard/tables`.
6. Enforce `inStock` (and `outletId` / non-zero lookup) in `CounterTakeawayService` / `DirectDeliveryService` / `ChannelsService` (or prune out-of-scope `channels` module in a dedicated cleanup step per `prd.md` §5).
7. Enforce `Plan.maxTables` on `createTable` and add real PostgreSQL RLS integration coverage for `categories`, `menu_items`, `modifier_groups`, `modifier_options`, `restaurant_tables`, `table_qr_tokens`, and `resolve_qr_token_hash()`.

---

## 10. Recommended Implementation Sequence for Phase 2

- **Phase 2, Step 2 — Security, Guards & Backend Contract Hardening (`menus` + `tables`):**
  - Fix `TenantStatusGuard` / `@AllowPendingTenant()` scope and add `@RequirePermissions(...)` on `MenusController` and `TablesController`.
  - Harden `MenusService` (`Prisma.JsonNull`, `@IsObject()`, `AuditLog` + `menu.updated` coverage, modifier option ID preservation), `TablesService` (`assignedWaiterId` outlet check, `Plan.maxTables`), `TableOperationsService` (`runInTenantTx`, DTO validation, `actorUserId`, atomic merge), and `downloadProtectedPdf` (`x-outlet-id`).
  - Expand Jest + live PostgreSQL RLS integration tests (`rls-integration.rls-spec.ts` + HTTP tests).
- **Phase 2, Step 3 — Live Menu Management UI (`/dashboard/menu`) & WebP Image Upload:**
  - Add typed menu/category/media helpers to `api-client.ts`, refactor `apps/web/src/features/menu/*` and `/dashboard/menu/page.tsx` inside `DashboardShell` with Category CRUD, Dish CRUD, Half/Full variants & modifiers builder, instant `In Stock / Out of Stock` toggles, and WebP image upload.
  - Verify live `Out of Stock` immediately blocks QR ordering (`/t/[token]` & `POST /public/qr/:token/orders`).
- **Phase 2, Step 4 — Table Floor Setup & Printable QR Sheet Completion (`/dashboard/tables`):**
  - Add live `table.status` badges, Revoke/Regenerate QR recovery, bulk/single PDF footer branding + `x-outlet-id` fix, reliable print flow, and live E2E verification of QR rotation invalidating old printed QR tokens.

---

## 11. Dependencies & Blockers

1. **Object Storage (`S3_STORAGE_DRIVER`):** Local environment uses `./uploads` fallback (`S3_STORAGE_DRIVER=local`); S3/R2 bucket credentials and CORS configuration are needed for cloud presigned uploads in staging/production.
2. **Pre-existing Out-of-Scope Modules (`channels`, `multistore`, `/order`):** `ChannelsService.directOnlineCheckout` and `/order` conflict with `prd.md` §5 and should either be pruned per Step 1 Audit §8.3 or patched for stock/outlet safety.
3. **Database & Runtime:** PostgreSQL `18.6` (`autonex_app`) is active; local Redis (`6379`) remains stopped (non-blocking for Phase 2).

---

## 12. Verification Executed (Baseline Read-Only Tests)

| Check                                       | Command                                                                                                                | Result              | Scope                                                                                             |
| :------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------- | :------------------ | :------------------------------------------------------------------------------------------------ |
| **Menus Unit Tests**                        | `pnpm --filter @autonex/api test -- menus.service.spec.ts tables-qr.spec.ts`                                           | **PASS (`exit 0`)** | `menus.service.spec.ts` + `tables-qr.spec.ts`: `2/2` suites, `19/19` tests passed (mocked Prisma) |
| **Table Ops / Assignment / Ordering Stock** | `pnpm --filter @autonex/api test -- table-operations.spec.ts waiter-table-assignment.spec.ts ordering.service.spec.ts` | **PASS (`exit 0`)** | `3/3` suites, `23/23` tests passed (mocked Prisma)                                                |
| **Live PostgreSQL RLS Tests**               | `pnpm --filter @autonex/api test:rls`                                                                                  | **PASS (`exit 0`)** | `1/1` suite, `7/7` live DB tests passed                                                           |
