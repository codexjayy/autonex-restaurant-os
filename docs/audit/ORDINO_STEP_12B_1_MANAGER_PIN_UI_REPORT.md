# ORDINO — Step 12B.1: Manager PIN Approval UI & Inactive-Outlet F-02 Fix Report

**Date:** 2026-12-10
**Scope:** Step 12B.1 — Resolve the confirmed F-06 Billing UI Manager/Owner PIN blocker and F-02 inactive-outlet access observation from [`docs/audit/ORDINO_STEP_12B_INDEPENDENT_VERIFICATION.md`](file:///d:/AutoNex%20Restaurant%20OS/docs/audit/ORDINO_STEP_12B_INDEPENDENT_VERIFICATION.md), without beginning Step 12C or performing Git commits.
**Status:** **COMPLETE**

---

## 1. Exact Changes Implemented

### A. Billing Manager & Owner PIN Approval UI (F-06 Blocker Fix)

1. **Exposed Outlet Discount Ceilings on Frontend API Type ([`apps/web/src/lib/api-client.ts`](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/lib/api-client.ts#L858-L865)):**
   - Added optional `maxCashierDiscountPercent?: number` and `maxManagerDiscountPercent?: number` to `OutletSettingsRecord` (already returned inside `GET /outlets` `settings`).
2. **Cohesive Approval Helper & State Controller ([`apps/web/src/features/billing/lib/billing-approval.ts`](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/features/billing/lib/billing-approval.ts)):**
   - `getDiscountApprovalRequirement(...)`: Reuses `@autonex/shared`'s `validateDiscountAuthorization` against live outlet limits (`5%` cashier / `20%` manager defaults):
     - `CASHIER` `> maxCashierDiscountPercent`: prompts for **Manager** PIN.
     - `MANAGER` `> maxManagerDiscountPercent`: prompts for **Owner** PIN.
     - `OWNER`, `CASHIER <= limit`, and `MANAGER <= limit` require **no** PIN.
   - `doesVoidRequireApprovalPin(role)` & `doesRefundRequireApprovalPin(role)`: Prompt for **Manager** PIN only for `CASHIER`.
   - `validateApprovalPin(...)`: Client-side preflight check rejecting empty/non-numeric/short PINs before network submission (without replacing backend `ManagerApprovalService` validation).
   - `executeApprovalProtectedAction(...)`: Reads trimmed PIN into memory, calls `clearPin()` **synchronously before awaiting the API call** (ensuring PIN state is cleared immediately on submission, success, validation error, or failure), handles fallback `403` approval-limit errors by revealing the PIN prompt (`revealPinPrompt: true`), and strips any accidental PIN echo via `formatBillingApprovalError(...)`.
3. **Billing Page Discount & Void Forms ([`apps/web/src/app/dashboard/billing/page.tsx`](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/billing/page.tsx)):**
   - Added ephemeral `useState('')` PIN states (`discountManagerPin`, `voidManagerPin`) and fallback prompt flags (`discountForcePinPrompt`, `voidForcePinPrompt`) — never persisted to `localStorage`, `sessionStorage`, URL query parameters, or logs.
   - Rendered masked numeric password inputs (`type="password"`, `inputMode="numeric"`, `autoComplete="one-time-code"`, `maxLength={6}`) with clear approver labels (`Manager` vs `Owner` + ceiling context).
   - Wired submission through `executeApprovalProtectedAction` -> `applyBillDiscount` / `voidBill` (`managerPin` DTO field) and cleared PIN/prompt/error states on submit, cancel, toggle, bill change, and outlet switch.
   - Passed `userRole` into `BillAuditPaymentsPanel`.
4. **Payment History Inline Refund Form ([`apps/web/src/features/billing/components/bill-audit-payments-panel.tsx`](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/features/billing/components/bill-audit-payments-panel.tsx)):**
   - Added ephemeral `refundManagerPin` and `refundForcePinPrompt` state plus masked numeric PIN field (`data-testid="refund-manager-pin-input"`) shown for `CASHIER` (or fallback `403`).
   - Wired `handleRefundSubmit` through `executeApprovalProtectedAction` -> `onIssueRefund` -> `createBillRefund` (`managerPin` DTO field + `Idempotency-Key` header), clearing PIN immediately on submit/success/failure/cancel/bill switch.
   - `OWNER` and `MANAGER` workflows (within Manager discount ceiling, void, refund) preserve 1-click behavior with zero PIN prompts.

### B. F-02 Inactive-Outlet Staff Access Fix

1. **[`apps/api/src/common/guards/jwt-auth.guard.ts`](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/common/guards/jwt-auth.guard.ts#L155-L315):**
   - Selected `outlet: { select: { isActive: true, deletedAt: true } }` in the live `membership` lookup so non-`OWNER` staff assigned to a deleted or inactive outlet (`isActive: false`) are rejected (`403 Forbidden`) even without an `x-outlet-id` header.
   - Enforced `if (targetOutlet.isActive === false && principal.role !== StaffRole.OWNER)` after `x-outlet-id` role sync so non-`OWNER` staff cannot switch into or target an inactive outlet via `x-outlet-id`.
   - `OWNER` retains access to inspect/reactivate inactive outlets (`PATCH /outlets/:id`).
2. **[`apps/api/src/modules/auth/auth.service.ts`](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/auth/auth.service.ts#L1545-L1558):**
   - Updated `switchOutlet` to also deny non-`OWNER` staff from switching to an outlet where `outlet.isActive === false`.

---

## 2. Tests Added & Verification Results

### New & Updated Tests

- **Frontend Approval Flow Unit Tests ([`apps/web/src/features/billing/lib/billing-approval.test.ts`](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/features/billing/lib/billing-approval.test.ts)):** 8 new tests covering role/outlet ceiling checks (`Cashier` 5%, `Manager` 20%, custom ceilings, `Owner` unlimited), void/refund role gating, PIN format validation, immediate pre-request PIN clearing on valid approval, blocking missing PINs without calling API, safe error display + immediate PIN clearing + clean retry after wrong PIN (`401`), unexpected `403` prompt reveal + PIN echo stripping, and Cancel handler cleanup + zero `localStorage`/`sessionStorage` writes.
- **Backend Guard Security Tests ([`apps/api/test/step12b-high-security.spec.ts`](file:///d:/AutoNex%20Restaurant%20OS/apps/api/test/step12b-high-security.spec.ts)):** Added assertions verifying `JwtAuthGuard` rejects non-`OWNER` staff accessing an inactive outlet both via `x-outlet-id` and via their assigned outlet token, while allowing `OWNER` access.

### Verification Commands (Post Final Edit)

| Check                                                                                                                                 | Result      | Exact Observed Outcome                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx tsx --test apps/web/src/features/billing/lib/billing-helpers.test.ts apps/web/src/features/billing/lib/billing-approval.test.ts` | **PASS**    | `19` passed, `0` failed (`11` helper tests + `8` approval PIN tests)                                                                                                                                                                                                 |
| `pnpm --filter @autonex/web typecheck`                                                                                                | **PASS**    | `tsc --noEmit` exited `0`                                                                                                                                                                                                                                            |
| `pnpm --filter @autonex/web lint`                                                                                                     | **PASS**    | `eslint` exited `0` (`0` errors, `12` pre-existing warnings in unrelated offline/sw files)                                                                                                                                                                           |
| `pnpm --filter @autonex/api typecheck`                                                                                                | **PASS**    | `tsc -p tsconfig.json --noEmit` exited `0`                                                                                                                                                                                                                           |
| `pnpm --filter @autonex/api lint`                                                                                                     | **PASS**    | `eslint` exited `0` (`0` errors)                                                                                                                                                                                                                                     |
| `pnpm --filter @autonex/api test`                                                                                                     | **PASS**    | `32` suites passed / `32` total, `236` tests passed / `236` total, `0` failed                                                                                                                                                                                        |
| `pnpm --filter @autonex/api test:rls`                                                                                                 | **PASS**    | `5` PostgreSQL RLS suites passed / `5` total, `23` tests passed / `23` total, `0` failed                                                                                                                                                                             |
| `npx prettier --check ...` (all 8 touched source/test files)                                                                          | **PASS**    | `All matched files use Prettier code style!`                                                                                                                                                                                                                         |
| `next build` / live Playwright browser E2E                                                                                            | **Not Run** | Skipped per constraint not to run `next build` while dev server may be active; UI approval state transitions are covered at the TypeScript unit/controller layer in `billing-approval.test.ts`, while live DOM Playwright execution remains unexecuted in Step 12B.1 |
