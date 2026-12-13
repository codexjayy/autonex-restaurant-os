# ORDINO — Complete Razorpay Removal & Direct UPI Payment Architecture Report

- **Date:** 2026-12-13
- **Application:** Ordino Restaurant OS (AutoNex Technologies)
- **Status:** **COMPLETE — VERIFIED**
- **Strict Constraints Respected:** Zero production deployments, zero production data modifications, zero destructive database migrations, zero historical migration edits, zero `git commit`/`git push` actions.

---

## 1. Summary of Razorpay Integrations Removed

Every Razorpay-specific runtime service, HTTP client, checkout endpoint, webhook endpoint, background reconciler, environment variable requirement, and frontend UI control has been completely removed:

### Deleted Backend Files (5)

1. `apps/api/src/modules/payments/razorpay-client.service.ts` — Razorpay HTTP API client, HMAC signature helper, and mock checkout simulator.
2. `apps/api/src/modules/payments/public-payments.controller.ts` — Guest QR Razorpay endpoints (`POST /public/qr/:token/payments/razorpay/order`, `/verify`, `/fail`).
3. `apps/api/src/modules/payments/webhooks.controller.ts` — POS Razorpay webhook endpoint (`POST /webhooks/razorpay`).
4. `apps/api/src/modules/payments/reconciliation.service.ts` — Razorpay stale payment & refund polling reconciler.
5. `apps/api/src/modules/subscriptions/payment-provider/razorpay-subscription.provider.ts` — SaaS Razorpay recurring mandate provider & webhook verifier.

### Removed API Routes (Verified HTTP `404` Live)

- `POST /api/v1/webhooks/razorpay` -> `404`
- `POST /api/v1/subscriptions/webhook/razorpay` -> `404`
- `POST /api/v1/public/qr/:token/payments/razorpay/order` -> `404`
- `POST /api/v1/public/qr/:token/payments/razorpay/verify` -> `404`
- `POST /api/v1/public/qr/:token/payments/razorpay/fail` -> `404`
- `POST /api/v1/payments/bills/:billId/razorpay/order` -> `404`
- `POST /api/v1/payments/razorpay/verify` -> `404`
- `POST /api/v1/payments/reconcile` -> `404`

### Package Manifests & SDKs

- Audited all `package.json` files across the workspace: **zero** `razorpay` npm SDK dependencies exist.

---

## 2. Files, Modules & Configuration Changed

### Backend (`apps/api`)

- `apps/api/src/modules/payments/payments.module.ts` — Removed `PublicPaymentsController`, `WebhooksController`, `RazorpayClientService`, `ReconciliationService`, and unused `TablesModule` import.
- `apps/api/src/modules/payments/payments.controller.ts` — Kept `POST /payments/bills/:billId/manual` and `POST /payments/bills/:billId/refunds`; removed Razorpay order, verify, and reconcile routes.
- `apps/api/src/modules/payments/payments.service.ts` — Removed `RazorpayClientService` injection, `applyPaymentFailureTx`, all Razorpay order/verify/fail/webhook methods, and gateway refund recovery methods. Preserved 100% of `recordManualPayment`, `applyPaymentSuccessTx`, atomic `issueRefund` (with `FOR UPDATE` row locking, Manager PIN approval, idempotency, partial/full refunds, audit logs, and outbox events), and `finalizeBillRefundTx`.
- `apps/api/src/modules/payments/dto/payments.dto.ts` — Removed `CreateRazorpayOrderDto`, `VerifyRazorpayPaymentDto`, `ReportPaymentFailureDto`; preserved `RecordManualPaymentDto` (`CASH`, `UPI_MANUAL`, `CARD`) and `CreateRefundDto`.
- `apps/api/src/modules/subscriptions/subscriptions.module.ts` — Removed `RazorpaySubscriptionProvider`.
- `apps/api/src/modules/subscriptions/payment-provider/subscription-payment.service.ts` — Defaulted provider to `manual_admin` (`ManualAdminPaymentProvider`); removed `RazorpaySubscriptionProvider` registration.
- `apps/api/src/modules/subscriptions/subscriptions.controller.ts` — Removed `@Public() @Post('webhook/:provider')`.
- `apps/api/src/modules/subscriptions/subscriptions.service.ts` — Set `renewalMode = 'MANUAL_UPI'`, `autoRenew = false`, removed `razorpaySubscriptionsEnabled` from responses, and updated `ownerChangePlan` to use `manual_admin` / direct AutoNex UPI QR invoicing.
- `apps/api/src/modules/subscriptions/subscription-upi.service.ts` & `dto/subscription-upi.dto.ts` — Removed `razorpaySubscriptionsEnabled` from DTO and response, locked `renewalMode` to `'MANUAL_UPI'`, and filtered `'RAZORPAY'` out of `supportedPaymentMethods`.
- `apps/api/src/common/config/env.validation.ts` — Removed `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_MOCK_MODE`, and `PAYMENT_RECONCILE_STALE_MINUTES`. Production startup no longer requires any Razorpay credentials while keeping all JWT, QR signing, S3, and multi-instance Redis guardrails intact.
- `apps/api/src/common/realtime/realtime-events.service.ts` — Removed `razorpaySignature` from redacted key list (generic `signature` and `secret` remain redacted).

### Frontend (`apps/web`)

- `apps/web/src/app/t/[token]/page.tsx` — Removed guest-side Razorpay checkout (`handleInitiateOnlinePayment`, `handleCompleteMockOnlinePayment`, `handleSimulateFailedPayment`, mock demo approval buttons, and "Pay Online" button). Replaced with a clean **"Pay at Counter (Cash / UPI QR / Card)"** notice showing the finalized bill amount due and guiding guests to settle at the restaurant counter.
- `apps/web/src/lib/api-client.ts` — Removed `RazorpayOrderResponse`, `VerifyPaymentResponse`, `ReconcileResultDto`, and `razorpaySubscriptionsEnabled`; locked `renewalMode` to `'MANUAL_UPI'`.
- `apps/web/src/app/dashboard/plan/page.tsx` — Updated `renewalMode` type to `'MANUAL_UPI'` and cleaned up Razorpay comments.
- `apps/web/src/components/super-admin/upi-verification-panel.tsx` — Removed the "Enable Automated Razorpay Subscriptions" checkbox, state, payload field, and `RAZORPAY` revenue filter option.
- `apps/web/src/app/super-admin/page.tsx` — Updated manual payment reference placeholder to `"UTR / Payment Ref"`.
- `apps/web/src/app/privacy/page.tsx` & `apps/web/src/app/terms/page.tsx` — Updated payment disclosures to accurately describe Ordino's direct counter Cash/UPI QR/Card settlement and AutoNex direct UPI QR subscription architecture with zero third-party payment gateways.

### Configuration, Seed & Scripts

- `.env.example` — Removed all `RAZORPAY_*` and `PAYMENT_RECONCILE_STALE_MINUTES` variables and documented the direct payment architecture.
- `prisma/seed.ts` & `scripts/sync-plan-prices.ts` — Updated Growth plan marketing copy from `"Razorpay Online & Split Payments"` to `"Counter UPI QR & Split Payments"`.
- `scripts/verify-legal-pages.cjs` — Updated legal disclosure check to assert Direct Payment Architecture without Razorpay.

### Tests Updated

- `apps/api/src/modules/subscriptions/subscription-upi.service.spec.ts`
- `apps/api/test/payments.service.spec.ts`
- `apps/api/test/subscription-payment-provider.spec.ts`
- `apps/api/test/split-bill-constraint.rls-spec.ts`
- `apps/api/test/step12a-critical-security.rls-spec.ts`
- `apps/api/test/step12a-critical-security.spec.ts`
- `apps/api/test/step12b-high-security.rls-spec.ts`
- `apps/api/test/step12b-high-security.spec.ts`
- `apps/api/test/step12c-security-hardening.spec.ts`
- `apps/api/test/step16a-blocker-closure.spec.ts`
- `apps/web/e2e/v1-acceptance.spec.ts`

---

## 3. Database Migration & Historical Financial Record Preservation

- **Database Migrations Added:** **None required (0 migrations).**
- **Explicit Financial Record Preservation Guarantee:**
  - Zero tables, columns, rows, or historical migrations were dropped or rewritten.
  - PostgreSQL enums `PaymentProvider` (`MANUAL`, legacy `RAZORPAY`) and `SubscriptionPaymentMethod` (`STATIC_UPI`, `BANK_TRANSFER`, `ADMIN_ASSISTED`, legacy `RAZORPAY`) and column `platform_settings.razorpay_subscriptions_enabled` (`false`) remain intact in the schema so **100% of historical `bills`, `payment_attempts`, `refunds`, `subscription_invoices`, `subscription_payment_submissions`, `subscriptions`, and `audit_logs` records remain completely valid, readable, and queryable**.
  - Runtime code never creates new `RAZORPAY` payment attempts, never registers a Razorpay provider, and actively filters `'RAZORPAY'` out of active payment methods.

---

## 4. Final Direct UPI Payment Architecture

### A. Restaurant Customer Payments (Counter Settlement)

1. Guest scans table QR (`/t/[token]`), browses live menu, places orders (multiple rounds supported), and tracks their live running bill.
2. Guest taps **Request Bill** -> final GST bill is generated and displayed on their phone along with clear counter settlement instructions (**Pay at Counter — Cash / UPI QR / Card**).
3. Guest pays at the restaurant counter via Cash, the restaurant's own physical UPI QR, or Card machine.
4. Authorized counter staff (`OWNER`, `MANAGER`, `CASHIER` with `PAYMENT_MANAGE`) verifies actual receipt in the restaurant's bank/UPI account, records the payment in `/dashboard/billing` (`POST /api/v1/payments/bills/:billId/manual`), and closes the bill & table session.
5. Full support preserved for **partial payments**, **split tenders** (Cash + UPI + Card), **equal & itemized split bills**, **Manager PIN-gated discounts/voids/refunds**, **GST PDF receipts**, and **immutable audit history**.

### B. AutoNex SaaS Subscriptions (Direct UPI QR + Super Admin Verification)

1. Restaurant Owner opens `/dashboard/plan` -> sees plans, invoice total (with 18% GST), and the official AutoNex UPI QR (`mrjackk26@oksbi` / `Jackk`).
2. Owner scans AutoNex's UPI QR, pays directly to AutoNex, and submits UTR/reference number, paid amount, timestamp, and optional screenshot (`POST /api/v1/subscriptions/invoices/:id/upi-submission`).
3. Subscription and invoice **remain `PENDING` / `SUBMITTED`** — UTR submission never auto-activates a subscription.
4. Authorized AutoNex **Super Admin** (`SUPER_ADMIN` + `ADMIN_PLATFORM`) verifies actual bank credit, inspects proof in `/super-admin/dashboard`, and approves (`POST /api/v1/admin/payment-submissions/:id/approve`) or rejects with reason.
5. Only upon Super Admin approval does a single database transaction mark the invoice `PAID`, activate/extend the subscription, and log the verifier, timestamp, amount, invoice, UTR, and decision in `audit_logs`.
6. Duplicate active UTRs are blocked at both application and PostgreSQL partial unique index level (`uq_subscription_payment_submission_active_utr`). No automatic renewal or recurring mandate exists (`renewalMode: 'MANUAL_UPI'`, `autoRenew: false`).

---

## 5. Security & Audit Safeguards Verified

- **Strict Role Separation:** AutoNex UPI QR configuration (`PATCH /admin/payment-config`, `POST /admin/payment-config/qr`) and UTR approval/rejection (`POST /admin/payment-submissions/:id/approve|reject`) strictly enforce `@Roles(SYSTEM_ROLE_SUPER_ADMIN)` + `@RequirePermissions(Permissions.ADMIN_PLATFORM)`. Restaurant owners/managers/cashiers cannot access these endpoints.
- **Restaurant vs. SaaS Separation:** Restaurant counter UPI payments are tenant/outlet-scoped (`PaymentAttempt` on `Bill`), completely isolated from AutoNex SaaS `SubscriptionPaymentSubmission` & `SubscriptionInvoice` records.
- **No Auto-Activation / Anti-Replay:** UTR submission leaves status `SUBMITTED`; duplicate UTRs and duplicate approvals are rejected atomically (`SELECT ... FOR UPDATE` + `uq_subscription_payment_submission_active_utr`).
- **Counter Financial Controls:** Cashier refunds, voids, and above-ceiling discounts continue to require verified Manager/Owner PIN (`ManagerApprovalService`), row locking (`FOR UPDATE`), and `Idempotency-Key` enforcement.

---

## 6. Verification Commands & Actual Results

| Verification Check                 | Command                                                                                                                                    | Result                                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| **API Typecheck**                  | `pnpm --filter @autonex/api typecheck`                                                                                                     | **PASS (`0` errors)**                                                                           |
| **Web Typecheck**                  | `pnpm --filter @autonex/web typecheck`                                                                                                     | **PASS (`0` errors)**                                                                           |
| **API ESLint**                     | `pnpm --filter @autonex/api lint`                                                                                                          | **PASS (`0` errors, 172 pre-existing warnings)**                                                |
| **Web ESLint**                     | `pnpm --filter @autonex/web lint`                                                                                                          | **PASS (`0` errors, 12 pre-existing warnings)**                                                 |
| **API Jest Suite**                 | `pnpm --filter @autonex/api test -- --runInBand`                                                                                           | **PASS (`36/36` suites, `258/258` tests)**                                                      |
| **PostgreSQL RLS Suite**           | `pnpm --filter @autonex/api test:rls`                                                                                                      | **PASS (`5/5` suites, `25/25` tests)**                                                          |
| **Web Unit Tests**                 | `npx tsx --test` (4 billing/reports/routing files)                                                                                         | **PASS (`28/28` tests)**                                                                        |
| **Playwright E2E — Live Billing**  | `playwright test e2e/billing-live.spec.ts`                                                                                                 | **PASS (`1/1`)**                                                                                |
| **Playwright E2E — Step 10 V1**    | `playwright test e2e/step10-v1-features.spec.ts`                                                                                           | **PASS (`3/3`)**                                                                                |
| **Playwright E2E — V1 Acceptance** | `playwright test e2e/v1-acceptance.spec.ts`                                                                                                | **PASS (`2/2`, including live `404` checks on removed Razorpay webhooks & `MANUAL_UPI` check)** |
| **Clean Production Builds**        | `pnpm --filter @autonex/api build` + `pnpm --filter @autonex/web build` _(with dev servers stopped)_                                       | **PASS (`0` errors, `26/26` static pages, `/t/[token]` `151 kB` First Load JS)**                |
| **Live Removed-Route Probe**       | `POST /webhooks/razorpay`, `/subscriptions/webhook/razorpay`, `/public/qr/test-token/payments/razorpay/order`, `/payments/razorpay/verify` | **ALL `404`**                                                                                   |

---

## 7. Remaining Risks & Notes

- **Local `.env` Cleanup (Manual Operator Action):** Your local `.env` file may still contain unused `RAZORPAY_*` keys; they are now completely ignored by `validateEnv()` and can be deleted from `.env` at your convenience.
- **Legacy DB Enum Values:** `PaymentProvider.RAZORPAY`, `SubscriptionPaymentMethod.RAZORPAY`, and `PlatformSettings.razorpaySubscriptionsEnabled` are intentionally retained in PostgreSQL strictly for backward compatibility with historical data and zero-downtime deployment safety; no runtime path writes or exposes them.
- **External Cloud Prerequisites (Unchanged):** Production deployment still requires provisioning production secrets, managed PostgreSQL (`autonex_app` `NOBYPASSRLS`), and S3/R2 storage (for durable UPI QR & proof screenshot storage). Razorpay credentials are **no longer required** for production startup or deployment.
