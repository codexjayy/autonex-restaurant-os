# ORDINO — Cleanup Step 6: Customers, Coupons & Loyalty Decoupling Report

Date: 2026-12-10
Scope: Identify and safely remove V1 runtime dependencies on out-of-scope Customers, Coupons, and Loyalty features from `BillingModule`, `BillingService`, `PaymentsModule`, `PaymentsService`, and `ReportsService`, without removing Prisma models, migrations, RLS policies, or unrelated modules.

---

## 1. Dependency Map (Before vs. After)

### Before Step 6

| Module / Service                          | Runtime Dependencies on Customers / Coupons / Loyalty                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BillingModule` (`billing.module.ts`)     | Imported `CustomersModule`.                                                                                                                                                                                                                                                                                                                                                                          |
| `BillingService` (`billing.service.ts`)   | Imported `CustomersService`, `calculateCouponDiscount`, `calculateLoyaltyPointsRedemption`; injected `customersService`; inside `consolidateBillTx`, mutated `diningSession.customerId` and queried `tx.coupon`, `tx.customer`, and `tx.loyaltyProgramConfig` when `couponCode` or `redeemLoyaltyPoints` was supplied; inside `voidBill`, called `customersService.processBillLoyaltyReversal(...)`. |
| `PaymentsModule` (`payments.module.ts`)   | Imported `CustomersModule`.                                                                                                                                                                                                                                                                                                                                                                          |
| `PaymentsService` (`payments.service.ts`) | Imported and injected `CustomersService`; inside `applyPaymentSuccessTx`, called `customersService.processBillLoyaltyAndCouponOnSettlement(...)` on `BillStatus.PAID`; inside `issueRefund`, called `customersService.processBillLoyaltyReversal(...)`.                                                                                                                                              |
| `ReportsService` (`reports.service.ts`)   | Queried `tx.couponRedemption.findMany(...)` (tenant-scoped, not outlet-scoped) inside `getOwnerOverview` and `getDiscountsRefundsReport` (with `include: { coupon }`).                                                                                                                                                                                                                               |

### After Step 6

| Module / Service  | Runtime Dependencies on Customers / Coupons / Loyalty                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BillingModule`   | **None** (`imports: [TablesModule]`).                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `BillingService`  | **None.** Zero imports or calls to `CustomersService`, `tx.customer`, `tx.coupon`, `tx.couponRedemption`, `tx.loyaltyProgramConfig`, `calculateCouponDiscount`, or `calculateLoyaltyPointsRedemption`. Preserves read-only snapshot of any existing `session.customerId` on new bills and preserves serialization of all historical bill columns (`customerId`, `couponId`, `couponDiscountPaise`, `loyaltyDiscountPaise`, `loyaltyPointsEarned`, `loyaltyPointsRedeemed`). |
| `PaymentsModule`  | **None** (`imports: [TablesModule, BillingModule]`).                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `PaymentsService` | **None.** Zero imports or calls to `CustomersService` or any CRM/coupon/loyalty table during manual payment capture, Razorpay verification, settlement, or refunds.                                                                                                                                                                                                                                                                                                         |
| `ReportsService`  | **None.** Zero queries to `tx.couponRedemption` or `tx.coupon`. `getOwnerOverview` and `getDiscountsRefundsReport` derive `couponDiscountsPaise` directly from existing tenant- and outlet-scoped `bill.couponDiscountPaise` snapshots without silently discarding historical bill data.                                                                                                                                                                                    |

---

## 2. Files Changed

- `apps/api/src/modules/billing/billing.module.ts` — Removed `CustomersModule` import.
- `apps/api/src/modules/billing/billing.service.ts` — Removed `CustomersService`, `calculateCouponDiscount`, and `calculateLoyaltyPointsRedemption` imports/injection; removed CRM/coupon/loyalty lookups from `consolidateBillTx` and loyalty reversal call from `voidBill`; preserved V1 manual discount, GST calculation, existing `session.customerId` snapshot, and historical bill DTO serialization.
- `apps/api/src/modules/payments/payments.module.ts` — Removed `CustomersModule` import.
- `apps/api/src/modules/payments/payments.service.ts` — Removed `CustomersService` import/injection; removed `processBillLoyaltyAndCouponOnSettlement` from `applyPaymentSuccessTx` and `processBillLoyaltyReversal` from `issueRefund`.
- `apps/api/src/modules/reports/reports.service.ts` — Removed `tx.couponRedemption.findMany` from `getOwnerOverview` and `getDiscountsRefundsReport`; computed `couponDiscountsPaise` from `bill.couponDiscountPaise` snapshots on `bills`.
- `apps/api/test/billing.service.spec.ts` — Added runtime-trap decoupling regression test verifying bill generation (even with legacy optional `couponCode`/`redeemLoyaltyPoints` DTO fields) and `voidBill` never touch `customer`, `coupon`, `couponRedemption`, `loyaltyProgramConfig`, or `customerLoyaltyLedger` while preserving V1 discounts and existing `session.customerId`.
- `apps/api/test/payments.service.spec.ts` — Added runtime-trap decoupling regression test verifying split-tender `UPI_MANUAL` + `CASH` settlement, session/table release, and partial refunds never touch CRM/coupon/loyalty tables.
- `apps/api/test/reports.service.spec.ts` — Added Test #16 with a `couponRedemption.findMany` runtime trap verifying `getOwnerOverview` and `getDiscountsRefundsReport` compute accurate sales, payment-method totals, and discount reports from `bills` snapshots alone.

---

## 3. V1 Behavior Verified Preserved

- Bill creation, itemized lines, GST calculations (exclusive/inclusive/none), round-off, and V1 manual flat/percentage discounts with mandatory reason.
- Cash, UPI (`UPI_MANUAL`), and Card manual payments (including split-tender partial settlement and full settlement).
- Equal and itemized bill splitting (`SplitBillService`) with live PostgreSQL partial unique index `uq_active_bill_per_session`.
- Refunds, bill voiding, and audit trails (`AuditLog`).
- Daily sales, payment-method breakdowns, and discounts/refunds reports.
- Tenant isolation, outlet scoping, and PostgreSQL RLS (`runInTenantTx`).

---

## 4. Verification Results

| Check                      | Command                                                                                                              | Exit Code | Result                                                                                                                                               |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Static V1 Dependency Scan  | `Select-String` across `billing`, `payments`, `reports` modules                                                      | `0`       | `0` matches for `CustomersModule`, `CustomersService`, `tx.customer`, `tx.coupon`, `tx.loyalty`, `calculateCouponDiscount`, `calculateLoyalty`       |
| Prettier Formatting        | `npx prettier --write` on all 8 modified `.ts` files                                                                 | `0`       | All formatted cleanly                                                                                                                                |
| API Typecheck              | `pnpm --filter @autonex/api typecheck`                                                                               | `0`       | Passed (`0` errors)                                                                                                                                  |
| API Lint                   | `pnpm --filter @autonex/api lint`                                                                                    | `0`       | Passed (`0` errors; `320` pre-existing `no-explicit-any` warnings in unrelated/test files)                                                           |
| Full API Jest Suite        | `pnpm --filter @autonex/api test`                                                                                    | `0`       | **38/38 suites passed, 309/309 tests passed** (including `billing`, `payments`, `split-billing`, `reports`, `customers`, `phase5-sessions-security`) |
| Live PostgreSQL RLS Suite  | `pnpm --filter @autonex/api test:rls`                                                                                | `0`       | **2/2 suites passed, 14/14 tests passed** (`rls-integration.rls-spec.ts` + `split-bill-constraint.rls-spec.ts`)                                      |
| Step 5/5A Live Browser E2E | `PLAYWRIGHT_BASE_URL=http://localhost:3000 pnpm --filter @autonex/web exec playwright test e2e/billing-live.spec.ts` | `0`       | **1/1 passed (`13.3s`)** against live Next.js + NestJS API + PostgreSQL                                                                              |

---

## 5. Remaining Dependencies & Module Removal Assessment

**`CustomersModule` is NOT yet completely independent across the entire repository** because out-of-scope modules and database definitions still reference it (intentionally preserved in Step 6):

1. **Module Registration:** `apps/api/src/app.module.ts` still imports `CustomersModule`.
2. **CustomersModule Itself:** `apps/api/src/modules/customers/*` (controllers, `CustomersService`, `PublicFeedbackController`, `NotificationDispatcherService`) and `apps/api/test/customers.service.spec.ts` remain intact.
3. **Out-of-Scope Module References:** `apps/api/src/modules/reservations/reservations.service.ts` still reads/writes `customerId` and `loyaltyPointsBalance` on `Customer`.
4. **Optional Legacy DTO / Client Fields:** `GenerateBillDto` (`apps/api/src/modules/billing/dto/billing.dto.ts`) and `apps/web/src/lib/api-client.ts` still retain optional `customerId`/`couponCode`/`redeemLoyaltyPoints` fields and legacy `/customers/*` client helpers (unused by V1 Billing UI).
5. **Database Schema, Migrations & RLS:** Prisma models `Customer`, `Coupon`, `CouponRedemption`, `LoyaltyProgramConfig`, `CustomerLoyaltyLedger`, `CustomerFeedback`, nullable columns on `Bill` / `DiningSession`, and their PostgreSQL RLS policies remain untouched.

**Conclusion:** V1 core flows (`Billing`, `Payments`, `SplitBill`, and `Reports`) are now **100% decoupled** from `CustomersModule`, `CustomersService`, coupons, and loyalty. `CustomersModule` itself can only be safely deleted in a later step after `ReservationsModule` and `AppModule` references (plus any unlinked frontend pages/client helpers) are retired.
