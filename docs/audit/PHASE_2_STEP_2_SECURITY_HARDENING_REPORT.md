# AutoNex Restaurant OS — Phase 2, Step 2: Security, Guards & Backend Contract Hardening (Menus + Tables)

**Date:** 2026-11-29  
**Phase / Step:** Phase 2 — Menu Management + QR Generation / Step 2 — Security, Guards & Backend Contract Hardening  
**Source of Truth:** `prd.md`, `plan.md`, `architecture.md`, `docs/audit/PHASE_2_STEP_1_MENU_QR_AUDIT_REPORT.md`

---

## 1. Security Fixes Implemented

1. **Blocked `LOCKED` Subscription Mutations (`apps/api/src/common/guards/tenant-status.guard.ts`):**
   - Removed `&& !allowPending` from the `TenantStatus.LOCKED` enforcement branch so `@AllowPendingTenant()` no longer bypasses read-only restrictions when a subscription is `LOCKED`. Only `GET`/`HEAD`/`OPTIONS` or `@AllowDuringLockOrSettlement()` routes are allowed when `LOCKED`.
   - Preserved `@AllowPendingTenant()` for `PENDING_APPROVAL` onboarding/setup routes while moving `@AllowPendingTenant()` on `TablesController` off live operational routes (`assignWaiter`, `transferTable`, `mergeTables`).
2. **Permission Enforcement (`@RequirePermissions`):**
   - Applied `Permissions.MENU_READ` / `Permissions.MENU_WRITE` on all `MenusController` routes and `Permissions.TABLE_READ` / `Permissions.TABLE_WRITE` / `Permissions.TABLE_OPERATIONS` on all `TablesController` routes.
3. **`TableOperationsService` RLS & Atomicity Hardening (`apps/api/src/modules/tables/table-operations.service.ts`):**
   - Replaced all direct `this.prisma.*` and `this.prisma.$transaction` calls with `this.prisma.runInTenantTx(..., tenantId)` so Layer 1 Prisma `$extends` and Layer 2 PostgreSQL RLS (`SET LOCAL app.current_tenant_id`) always enforce tenant isolation.
   - Replaced `@Body() dto: any` and client-supplied `dto.outletId` fallback with `TransferTableDto` / `MergeTablesDto` and `requireOutletContext(principal)`.
   - Corrected `AuditLog.actorUserId` to record the user's `users.id` (`staffUserId` or `membership.userId`) instead of `staffMembershipId`.
   - Made `mergeTables` primary session creation + consolidation fully atomic inside `runInTenantTx` and added optional `managerPin` authorization.
4. **Waiter Assignment Validation (`apps/api/src/modules/tables/tables.service.ts`, `dto/table.dto.ts`):**
   - Enforced `@IsUUID()` (`ValidateIf` for nullable values) on `UpdateTableDto.assignedWaiterId` and `AssignWaiterDto.waiterMembershipId`.
   - Added active outlet membership lookup in `TablesService.updateTable` (`id: dto.assignedWaiterId, outletId: ctx.outletId, isActive: true`), rejecting cross-tenant/cross-outlet memberships with `NotFoundException`.
5. **QR PDF Outlet Context (`apps/web/src/lib/api-client.ts`):**
   - Updated `downloadProtectedPdf` to include the `x-outlet-id` header from the active tenant session on both the initial request and 401 token-refresh retry.
6. **Media Upload & DTO Hardening (`apps/api/src/modules/menus/`):**
   - Closed the raw uncompressed S3 `PUT` bypass in `MediaService.createPresignedUploadUrl`; all menu image uploads now route through `POST /api/v1/menus/images/upload` so `sharp` enforces magic-byte verification, EXIF auto-rotation, `<=800x800` resizing, and `image/webp` compression before local or S3 persistence.
   - Added `@IsObject()` on `translationsJson` across `CategoryDto` and `MenuItemDto`, used `Prisma.JsonNull` for null JSON updates, and added `AuditLog` + `menu.updated` realtime events to `updateCategory`, `reorderCategories`, `deleteCategory`, and `toggleModifierOptionStock`.
7. **Direct Ordering Stock Validation (`channels.service.ts`, `counter-takeaway.service.ts`, `direct-delivery.service.ts`):**
   - Enforced item existence within the target `outletId`, eliminated `basePricePaise ?? 0` fallback in `ChannelsService.directOnlineCheckout`, and rejected `inStock === false` menu items and modifier options with `ConflictException` (`ErrorCode.OUT_OF_STOCK`).

---

## 2. Files Modified / Created

- `apps/api/src/common/guards/tenant-status.guard.ts`
- `apps/api/src/modules/menus/menus.controller.ts`
- `apps/api/src/modules/menus/menus.service.ts`
- `apps/api/src/modules/menus/media.service.ts`
- `apps/api/src/modules/menus/dto/category.dto.ts`
- `apps/api/src/modules/menus/dto/menu-item.dto.ts`
- `apps/api/src/modules/tables/tables.controller.ts`
- `apps/api/src/modules/tables/tables.service.ts`
- `apps/api/src/modules/tables/table-operations.service.ts`
- `apps/api/src/modules/tables/dto/table.dto.ts`
- `apps/api/src/modules/channels/channels.service.ts`
- `apps/api/src/modules/ordering/counter-takeaway.service.ts`
- `apps/api/src/modules/ordering/direct-delivery.service.ts`
- `apps/web/src/lib/api-client.ts`
- `apps/api/test/phase2-security.spec.ts` _(created)_
- `apps/api/test/table-operations.spec.ts`
- `apps/api/test/tables-qr.spec.ts`
- `apps/api/test/menus.service.spec.ts`
- `apps/api/test/channels.service.spec.ts`
- `apps/api/test/counter-takeaway-ordering.spec.ts`
- `apps/api/test/direct-delivery.spec.ts`
- `apps/api/test/subscriptions.service.spec.ts`
- `apps/api/test/rls-integration.rls-spec.ts`

---

## 3. Verification Results

- **`pnpm --filter @autonex/api test`:** `35/35` suites passed, `274/274` tests passed.
- **`pnpm --filter @autonex/api test:rls`:** `1/1` suite passed, `8/8` live PostgreSQL RLS tests passed (including cross-tenant read/insert blocking on `categories`, `menu_items`, `modifier_groups`, `modifier_options`, `restaurant_tables`, `table_qr_tokens`, and `resolve_qr_token_hash()`).
- **`pnpm typecheck` & `pnpm lint`:** Passed (`0` TypeScript errors, `0` ESLint errors; `311` pre-existing `no-explicit-any` warnings in `@autonex/api`, `44` in `@autonex/web`).
- **`pnpm format:check`:** Passed (`All matched files use Prettier code style!`).
- **Live Edge QR PDF Check:** Verified `/dashboard/tables` bulk QR PDF request sends `x-outlet-id` matching the active outlet and returns HTTP `200` (`autonex-all-table-qr-codes.pdf`).
