# ORDINO — SaaS Subscription, Static UPI Payment & Plan Management Implementation Report

**Date:** 2026-12-13  
**Scope:** Restaurant `/dashboard/plan` Plan & Support redesign, AutoNex global static UPI QR payment configuration, restaurant UPI proof/UTR submission, internal Super Admin payment verification workflow, and verified platform revenue dashboard.  
**Acceptance Verdict:** **PASS** (all backend unit/security/RLS tests, 15/15 live HTTP E2E checks, and clean API + Web production builds passed; interactive Chrome DevTools visual recording was unavailable only because local Chrome remote debugging was not active, so live HTTP/API/UI route verification was executed instead).

---

## 1. Existing Architecture & Gap Summary

Before implementation, the existing SaaS billing module had four core gaps:

1. **No platform UPI QR / merchant payment configuration:** `PlatformSettings` stored only support email/phone, trial/grace defaults, and GST rate — no AutoNex UPI ID, merchant display name, or static QR asset.
2. **Misleading renewal & duplicate warning UI on `/dashboard/plan`:** `DashboardShell` rendered a global grace-period banner while `/dashboard/plan` rendered a second grace-period banner; `Subscription.autoRenew` defaulted to `true`, causing `/dashboard/plan` to display `Auto-Renewal: Active (ON)` even though automated Razorpay mandates were not live.
3. **No structured UPI payment proof submission or Super Admin verification queue:** Owners could generate a `PENDING` invoice, but had no in-app way to view AutoNex's official UPI QR, submit UTR/payment proof/screenshot, or track verification status (`SUBMITTED` / `UNDER_REVIEW` / `REJECTED` / `PAID`).
4. **No verified-only platform revenue analytics or downloadable PDF tax invoices:** Super Admin had only a basic flat invoice list with manual Mark Paid, without UTR uniqueness enforcement, protected screenshot inspection, rejection reasons, or filterable verified-only CSV revenue reporting.

---

## 2. Database Schema, Migration & RLS Changes

- **Prisma Schema:** [schema.prisma](file:///d:/AutoNex%20Restaurant%20OS/prisma/schema.prisma)
  - Extended `SubscriptionInvoiceStatus` with `SUBMITTED`, `UNDER_REVIEW`, `REJECTED`.
  - Added enums `SubscriptionPaymentSubmissionStatus` (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`) and `SubscriptionPaymentMethod` (`STATIC_UPI`, `BANK_TRANSFER`, `RAZORPAY`, `ADMIN_ASSISTED`).
  - Extended `PlatformSettings` (`platform_settings`) with `upiId`, `upiMerchantName`, `upiQrImageKey`, `upiPaymentInstructions`, `supportedPaymentMethodsJson`, `razorpaySubscriptionsEnabled`.
  - Extended `SubscriptionInvoice` (`subscription_invoices`) with `paymentMethod`, `verifiedByUserId`, `verifiedAt`, and relation `paymentSubmissions`.
  - Added tenant-scoped model `SubscriptionPaymentSubmission` (`subscription_payment_submissions`) storing UTR reference, submitted amount, client payment timestamp, optional UPI app, payer name, private screenshot key/mime, review state, rejection reason, info request message, and reviewer metadata.
- **Forward-Only Migration:** [migration.sql](file:///d:/AutoNex%20Restaurant%20OS/prisma/migrations/20261213140000_saas_upi_subscription_payments/migration.sql)
  - Applied cleanly via `prisma migrate deploy` (35/35 migrations applied).
  - Enforces global duplicate-UTR protection at the PostgreSQL level via partial unique index:
    `uq_subscription_payment_submission_active_utr ON subscription_payment_submissions (UPPER(utr_reference)) WHERE status IN ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED')`.
  - Enables `ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` on `subscription_payment_submissions` with policy `tenant_isolation_subscription_payment_submissions` for `autonex_app`.
- **RLS & Tenant Guard Parity:**
  - Added `'subscription_payment_submissions'` to [rls-policies.sql](file:///d:/AutoNex%20Restaurant%20OS/prisma/rls-policies.sql).
  - Added `'SubscriptionPaymentSubmission'` to `TENANT_SCOPED_MODELS` in [tenant-guard.ts](file:///d:/AutoNex%20Restaurant%20OS/packages/database/src/tenant-guard.ts).
  - Shared enums updated in [enums.ts](file:///d:/AutoNex%20Restaurant%20OS/packages/shared/src/enums.ts).

---

## 3. Platform Static UPI QR Configuration (AutoNex Global)

- The platform owner's real static UPI QR image was saved to `apps/api/uploads/platform/autonex-upi-qr.jpg` and configured in `platform_settings` (`id = 'default'`):
  - **Merchant Display Name:** `Jackk`
  - **UPI ID:** `mrjackk26@oksbi`
  - **QR Asset Key:** `platform/autonex-upi-qr.jpg`
  - **Razorpay Subscriptions Enabled:** `false` (`renewalMode = 'MANUAL_UPI'`)
- **No hardcoded fake credentials or QR fallbacks:** If `upiId`, `upiMerchantName`, or `upiQrImageKey` is missing in `PlatformSettings`, `GET /api/v1/subscriptions/payment-config` returns `isConfigured: false`, `/dashboard/plan` displays a clear setup warning, and `POST /api/v1/subscriptions/invoices/:id/upi-submission` rejects submissions cleanly.
- **Super Admin Management:** Strictly `@Roles(SUPER_ADMIN)` + `@RequirePermissions(ADMIN_PLATFORM)` endpoints (`GET /admin/payment-config`, `PATCH /admin/payment-config`, `POST /admin/payment-config/qr`) validate UPI VPA format, sanitize uploaded QR images via `sharp` (PNG/JPG/WebP, max 5 MB), and write `AuditLog` entries.

---

## 4. Backend APIs Implemented

- **New Service & DTOs:**
  - [subscription-upi.service.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/subscriptions/subscription-upi.service.ts)
  - [subscription-upi.dto.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/subscriptions/dto/subscription-upi.dto.ts)
- **Restaurant Owner / Staff Endpoints** ([subscriptions.controller.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/subscriptions/subscriptions.controller.ts)):
  - `GET /api/v1/subscriptions/payment-config` — Public-safe AutoNex UPI payment config (`OWNER`, `MANAGER`, `CASHIER` + `TENANT_READ`).
  - `POST /api/v1/subscriptions/invoices/:id/upi-submission` — Owner-only (`OWNER` + `TENANT_UPDATE`) multipart/JSON UTR + optional screenshot submission. Validates invoice ownership, payable status, exact `submittedAmountPaise === invoice.totalPaise`, valid payment timestamp, global UTR uniqueness, and image magic bytes via `sharp`. Stores screenshots privately outside public `/uploads/` in `apps/api/private-uploads/subscription-proofs/`. Sets invoice & submission to `SUBMITTED`; **never auto-activates subscription**.
  - `GET /api/v1/subscriptions/payment-submissions/:id/screenshot` — Tenant-scoped authenticated private screenshot fetch (`Cache-Control: private, no-store`).
  - `GET /api/v1/subscriptions/invoices/:id/receipt/pdf` — Server-generated GST tax invoice PDF via `pdfkit`.
- **Internal Super Admin Endpoints** ([admin.controller.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/admin/admin.controller.ts), class-level `@Roles(SUPER_ADMIN)` + `@RequirePermissions(ADMIN_PLATFORM)`):
  - `GET /api/v1/admin/payment-config`, `PATCH /api/v1/admin/payment-config`, `POST /api/v1/admin/payment-config/qr`
  - `GET /api/v1/admin/payment-submissions` — Filterable queue with status counts, expected vs submitted amount check, and full verification history.
  - `GET /api/v1/admin/payment-submissions/:id/screenshot` — Protected screenshot preview stream.
  - `POST /api/v1/admin/payment-submissions/:id/approve` — Atomic transaction locking submission, invoice, and subscription (`FOR UPDATE`), revalidating status, exact amount, and global UTR uniqueness, marking submission `APPROVED`, invoice `PAID`, activating/extending subscription safely without shortening an active newer period, setting `autoRenew = false`, syncing tenant status to `ACTIVE`, and emitting realtime `subscription.updated`.
  - `POST /api/v1/admin/payment-submissions/:id/reject` — Enforces mandatory reason (min 5 chars), marks submission & invoice `REJECTED`, never activates subscription.
  - `POST /api/v1/admin/payment-submissions/:id/review` — Marks `UNDER_REVIEW` with internal notes and optional message to owner.
  - `GET /api/v1/admin/revenue/summary` & `GET /api/v1/admin/revenue/export` — Verified-only (`PAID`) platform revenue totals, monthly/yearly/plan-wise breakdowns, queue counts, filters, and CSV export.

---

## 5. Frontend UI Implementations

- **Restaurant `/dashboard/plan`** ([page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/plan/page.tsx)):
  - Passes `hideSubscriptionBanner` to `DashboardShell` to eliminate duplicate grace-period warnings.
  - Displays honest `Manual renewal (UPI)` status instead of fake `Auto-Renew ON`.
  - Shows authoritative server pricing with Base + 18% GST = Total Payable and a pre-invoice confirmation modal.
  - Static UPI QR Payment & UTR Submission modal displays the official AutoNex QR, merchant name, copyable UPI ID, exact payable amount, optional mobile `upi://pay` link with recipient-verification disclaimer, and UTR/screenshot proof submission form.
  - Complete invoice history with status badges (`PENDING PAYMENT`, `PENDING VERIFICATION`, `UNDER REVIEW`, `PAID (VERIFIED)`, `REJECTED`), inline rejection/info-request messages, HTML Receipt modal, and PDF download.
- **Internal Super Admin `/super-admin`** ([upi-verification-panel.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/components/super-admin/upi-verification-panel.tsx), wired into [page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/super-admin/page.tsx)):
  - **UPI Verification Queue:** Search/filter, protected screenshot viewer, Approve & Activate, Reject (mandatory reason), and Under Review / Request Info.
  - **Verified Platform Revenue:** Strict `PAID`-only collected revenue KPIs, plan-wise breakdown, multi-filter ledger, and authenticated CSV export.
  - **AutoNex UPI QR Settings:** Upload/replace QR image, edit UPI ID, merchant name, instructions, support contact, and Razorpay future toggle.
  - Completely hidden from all restaurant client roles and sidebars.

---

## 6. Verification & Test Evidence

| Verification Check                                                         | Result   | Details                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@autonex/shared` build & `@autonex/api` typecheck                         | **PASS** | 0 TypeScript errors                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `@autonex/web` typecheck                                                   | **PASS** | 0 TypeScript errors                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| New UPI security & revenue Jest suite (`subscription-upi.service.spec.ts`) | **PASS** | 9/9 tests passed (missing QR config, valid submission without auto-activation, duplicate UTR 409, amount mismatch 400, invalid screenshot 400, atomic approval + double-approval 409, mandatory rejection reason, verified-only revenue accounting, RBAC metadata)                                                                                                                                                                                                                                                        |
| Full API Jest suite                                                        | **PASS** | **36/36 suites, 268/268 tests passed** (zero regressions in billing, split-bill, refunds, KDS, sessions, ordering)                                                                                                                                                                                                                                                                                                                                                                                                        |
| PostgreSQL RLS integration suite (`test:rls`)                              | **PASS** | **5/5 suites, 25/25 tests passed**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `@autonex/database` tenant-guard suite                                     | **PASS** | 3/3 tests passed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Live HTTP E2E against `:4000` + `:3000` + PostgreSQL 18                    | **PASS** | **15/15 checks passed**: QR asset HTTP 200, Owner login, `renewalMode=MANUAL_UPI` & `autoRenew=false`, invoice generation, UTR submission (`SUBMITTED`), duplicate UTR blocked (`409`), Owner blocked from Super Admin approve (`403`), Super Admin login, pending queue listing, atomic approval (`PAID` + `ACTIVE`), duplicate approval blocked (`409`), revenue summary + CSV export, valid `%PDF-` receipt download, `/dashboard/plan` & `/super-admin` HTTP 200. Synthetic E2E invoice/submission cleaned afterward. |
| Production builds (`@autonex/api build` & `@autonex/web build`)            | **PASS** | Executed after stopping dev servers; verified clean exit code 0 (see task log)                                                                                                                                                                                                                                                                                                                                                                                                                                            |

---

## 7. Preserved Boundaries & Operational Notes

- **Restaurant POS Billing untouched:** Customer dining payments, Cash/UPI/Card settlement, split bills, refunds, and daily sales reports remain completely separate from SaaS platform subscription billing.
- **Razorpay & Admin-Assisted Invoicing preserved:** Existing `RazorpaySubscriptionProvider` (gated until merchant KYC) and Admin-assisted `mark-paid` workflow remain intact.
- **No commits, pushes, or production deployments performed.**
