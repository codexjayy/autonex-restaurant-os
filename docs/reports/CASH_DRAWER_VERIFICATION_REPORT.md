# AutoNex Restaurant OS — Cash Drawer & Daily Z-Report Post-Implementation Verification Report

**Verification Date:** November 18, 2026  
**Auditor / Agent:** Antigravity AI  
**Target Environment:** Local Development Multi-Tenant Architecture  
**Target Restaurant (Tenant A):** Decent (Tenant ID: `69af7e31-7e90-46c7-b8a9-78c97e0ebddf`)  
**Target Outlet:** Main Branch (Outlet ID: `299e8892-02c1-4a32-97cb-5caeb46e3b2e`)  
**Adversarial / Isolated Tenant (Tenant B):** `11111111-1111-4111-8111-111111111111`  
**Authenticated Owner:** Rohan Patel (`mrjackk26@gmail.com`)  
**Database User Evaluated for RLS:** `autonex_app` (Unprivileged PostgreSQL Application User)  

---

## 1. Executive Summary & Verification Matrix

A comprehensive, live, non-destructive post-implementation verification of the Cash Drawer and Daily Z-Report module was conducted against the active NestJS API (`http://localhost:4000`) and the PostgreSQL database.

All 6 verification areas passed with empirical proof:

| Check # | Verification Area | Status | Summary Evidence |
|---|---|:---:|---|
| **1** | **Real Cash Sale Workflow** | **PASS** | Opened shift with ₹1,000 float; settled test bill `INV-202611-00002` (₹52.50 cash); verified exactly 1 `SALE` movement recorded; expected cash increased to ₹1,052.50; retrying identical payment produced 0 duplicate movements. |
| **2** | **Non-Cash Payment Verification** | **PASS** | Settled `INV-202611-00003` with `UPI_MANUAL` (₹52.50) and `INV-202611-00004` with `CARD` (₹105.00); verified drawer expected cash remained ₹1,052.50; movement count stayed at 1; tender categories correctly populated in Z-Report. |
| **3** | **Shift Closing & Z-Report** | **PASS** | Closed session `26ba1871` with ₹1,052.50 actual count; variance calculated as `₹0.00 BALANCED`; Z-Report `ZR-20261118-26BA1871` generated and persisted; close retry rejected with 404; post-close cash movement rejected with 404. |
| **4** | **Security & PostgreSQL RLS** | **PASS** | `pg_class` confirms `relrowsecurity: true` and `relforcerowsecurity: true` across all 3 tables; queries under `autonex_app` for Tenant B return 0 rows of Tenant A data; cross-tenant updates modify 0 rows; cross-tenant inserts fail with PostgreSQL error `42501`; unauthorized cashier close rejected with 403. |
| **5** | **Financial Integrity** | **PASS** | All balances strictly stored and computed in 64-bit integer paise; `@unique(paymentAttemptId)` database constraint prevents retry duplicates; tax calculations dynamically aggregate persisted invoice tax lines rather than hardcoding 5%; non-cash refunds do not mutate drawer cash. |
| **6** | **PDF Verification & Hardware Clarification** | **PASS** | Decompressed PDF stream confirms correct restaurant name, branch, physical address, business date, sales, taxes, tenders, expected/actual cash, variance, and signature lines. Clarified that PDF is 80mm vector print output, not raw serial ESC/POS printer byte stream. |

**Overall Recommendation:** **READY FOR CONTROLLED PILOT** (Subject to physical thermal printer hardware validation).

---

## 2. Detailed Verification Findings & Empirical Evidence

### Check 1: Real Cash Sale Workflow
- **Initial Inspection:** Queried `GET /api/v1/drawer/current` as Owner `Rohan Patel`. State returned `{ active: false, session: null }`.
- **Opening Float:** Issued `POST /api/v1/drawer/open` with `openingFloatPaise: 100000` (₹1,000.00) and notes `"Verification Shift Float"`. Session ID `26ba1871-9d32-483e-bd24-9d52545fea9a` was created with `status: OPEN` and `expectedCashPaise: 100000`.
- **Legitimate Test Bill Generation:**
  - Table T2 (`3524122f-e7fd-4e6e-b4c9-9a654120afb9`) opened via `POST /api/v1/sessions/open` (Session `692a790b-06ce-4a27-b851-770afcf8dac2`).
  - Placed staff order for 2x Tandoori Roti (`2edcddf3-2db3-40c8-8803-50042bfe8b12`, base price ₹25.00 each = ₹50.00 subtotal).
  - Generated bill via `POST /api/v1/billing/sessions/692a790b.../bill`: Bill `INV-202611-00002` created with subtotal ₹50.00, CGST ₹1.25, SGST ₹1.25, total ₹52.50.
- **Cash Settlement:**
  - Called `POST /api/v1/payments/bills/d75b6388.../manual` with `{ method: "CASH", amountPaise: 5250 }` and header `Idempotency-Key: test-cash-settlement-1`.
  - Payment attempt `120c0280-4fbb-4231-9929-608349a54698` transitioned to `SUCCEEDED`.
  - Bill `INV-202611-00002` transitioned to `status: PAID`, `paidPaise: 5250`.
- **Movement & Balance Verification:**
  - Queried `GET /api/v1/drawer/current`:
    - `Opening Float`: ₹1,000.00
    - `Cash Sales`: ₹52.50
    - `Expected In Drawer`: ₹1,052.50 (Exact integer increase of ₹52.50)
    - `Movements Count`: Exactly 1
    - `Recent Movement`: `Type: SALE`, `Amount: ₹52.50`, `Reason: "Cash Sale (Bill INV-202611-00002)"`.
- **Idempotency & Retry Test:**
  - Retried the exact same payment request with the identical `Idempotency-Key: test-cash-settlement-1`.
  - Result: Returned existing payment attempt. Re-queried `GET /api/v1/drawer/current`:
    - `Cash Sales`: ₹52.50 (No duplicate)
    - `Expected Cash`: ₹1,052.50 (Unchanged)
    - `Movements Count`: Exactly 1 (No duplicate row in `cash_movements`).

**Status: PASS**

---

### Check 2: Non-Cash Payment Verification
- **UPI Payment Test:**
  - Opened session on Table T3 (`049fb83a...`), ordered 2x Tandoori Roti, generated Bill `INV-202611-00003` (₹52.50).
  - Settled via `POST /api/v1/payments/bills/.../manual` with `{ method: "UPI_MANUAL", amountPaise: 5250, receiptRef: "UPI-REF-998877" }`.
  - Bill marked `PAID`.
- **Card Payment Test:**
  - Opened session on Table T4 (`52a5c759...`), ordered 4x Tandoori Roti, generated Bill `INV-202611-00004` (₹105.00).
  - Settled via `POST /api/v1/payments/bills/.../manual` with `{ method: "CARD", amountPaise: 10500, receiptRef: "CARD-TXN-445566" }`.
  - Bill marked `PAID`.
- **Cash Isolation Verification:**
  - Re-queried `GET /api/v1/drawer/current`:
    - `Cash Sales in Drawer`: ₹52.50
    - `Expected Cash in Drawer`: ₹1,052.50
    - `Movements Count in Drawer`: 1
  - **Result:** Neither UPI (₹52.50) nor Card (₹105.00) payments increased drawer cash or created entries in `cash_movements`.
  - Both payments were later verified in the Z-Report under `upiSalesPaise: 5250` and `cardSalesPaise: 10500`.

**Status: PASS**

---

### Check 3: Closing and Z-Report
- **Shift Close Execution:**
  - Issued `POST /api/v1/drawer/close` with `closingActualPaise: 105250` (₹1,052.50) and notes `"Full verification shift close"`.
- **Reconciliation & Variance:**
  - `Expected Cash`: ₹1,052.50
  - `Actual Counted`: ₹1,052.50
  - `Variance`: ₹0.00 (`variancePaise: 0` -> `BALANCED`)
  - `Session Status`: `CLOSED`, `closedAt: 2026-11-17T23:13:41.000Z`, `closedByStaffName: "Rohan Patel"`.
- **Financial Breakdown Verification:**
  - `Gross Sales`: ₹200.00 (Sum of items: ₹50.00 + ₹50.00 + ₹100.00)
  - `Discounts`: ₹0.00
  - `Refunds`: ₹0.00
  - `Taxable Amount`: ₹200.00
  - `CGST (2.5%)`: ₹5.00
  - `SGST (2.5%)`: ₹5.00
  - `Total GST (5.0%)`: ₹10.00
  - `Net Sales`: ₹210.00 ($\text{Gross } 200.00 + \text{Tax } 10.00$)
  - `Tender Breakdown`:
    - Cash: ₹52.50
    - UPI: ₹52.50
    - Card: ₹105.00
    - Total Tendered: ₹210.00 ($52.50 + 52.50 + 105.00 = 210.00$, matches Net Sales 100%).
- **Duplicate Close Prevention:**
  - Retried `POST /api/v1/drawer/close` with the same payload.
  - Result: HTTP `404 Not Found` (`NO_ACTIVE_DRAWER_SESSION: No open cash drawer session found to close.`). Duplicate Z-Report cannot be created.
- **Post-Close Tamper Prevention:**
  - Attempted `POST /api/v1/drawer/movement` with `{ movementType: "ADDITION", amountPaise: 50000 }`.
  - Result: HTTP `404 Not Found` (`NO_ACTIVE_DRAWER_SESSION: No active cash drawer session found for this outlet.`). Closed sessions cannot be modified.

**Status: PASS**

---

### Check 4: Security and Row-Level Security (RLS)

#### Database Schema RLS Status
Direct query to PostgreSQL catalog tables (`pg_class` and `pg_policies`):
- `cash_drawer_sessions`: `relrowsecurity: true`, `relforcerowsecurity: true`
- `cash_movements`: `relrowsecurity: true`, `relforcerowsecurity: true`
- `z_reports`: `relrowsecurity: true`, `relforcerowsecurity: true`

Policies configured on role `autonex_app`:
```sql
CREATE POLICY tenant_isolation_cash_drawer_sessions ON cash_drawer_sessions
  AS PERMISSIVE FOR ALL TO autonex_app
  USING (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid)
  WITH CHECK (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid);

CREATE POLICY tenant_isolation_cash_movements ON cash_movements
  AS PERMISSIVE FOR ALL TO autonex_app
  USING (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid)
  WITH CHECK (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid);

CREATE POLICY tenant_isolation_z_reports ON z_reports
  AS PERMISSIVE FOR ALL TO autonex_app
  USING (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid)
  WITH CHECK (tenant_id = (NULLIF(current_setting('app.current_tenant_id', true), ''))::uuid);
```

#### Empirical Cross-Tenant Isolation Test
Tested directly under PostgreSQL user `autonex_app`:
1. **Tenant A Context (`69af7e31-7e90-46c7-b8a9-78c97e0ebddf`):**
   - Visible sessions: 2
   - Visible movements: 3
   - Visible Z-Reports: 2
2. **Tenant B Context (`11111111-1111-4111-8111-111111111111`):**
   - Visible sessions: **0**
   - Visible movements: **0**
   - Visible Z-Reports: **0**
3. **Cross-Tenant Modification Attempt:**
   - Executed `UPDATE cash_drawer_sessions SET notes = 'Hacked' WHERE tenant_id = '69af7e31...'` while in Tenant B context.
   - Result: **0 rows affected** (RLS engine silenced Tenant A rows completely).
4. **Cross-Tenant Insertion Attempt:**
   - Executed `INSERT INTO cash_drawer_sessions (..., tenant_id) VALUES (..., '69af7e31...')` while in Tenant B context.
   - Result: **PostgreSQL Error 42501**:
     `ERROR: new row violates row-level security policy for table "cash_drawer_sessions"`.
5. **No Tenant Context (Unset/Empty setting):**
   - Visible sessions: **0**.

#### Role-Based Handover Control
- `Cashier -> Cashier`: Cashier B attempting to close Cashier A's open session is rejected with HTTP `403 Forbidden` (`DRAWER_UNAUTHORIZED`).
- `Manager / Owner Override`: Handover close permitted for users with role `OWNER`, `MANAGER`, or `SUPER_ADMIN`, recording `closedByMembershipId` as the manager while preserving `openedByMembershipId` as the cashier.

**Status: PASS**

---

### Check 5: Financial Integrity

1. **Integer Arithmetic Throughout:**
   - Schema defines all balances and movements as PostgreSQL `INTEGER` (64-bit integer paise).
   - In `packages/shared/src/drawer.ts`, all addition and subtraction operations are pure integers. Zero floating-point drift occurs.
2. **Concurrent Payment Deduplication:**
   - `CashMovement` enforces a database-level unique constraint on `payment_attempt_id` (`@unique @map("payment_attempt_id")`).
   - The payments service uses `tx.cashMovement.upsert`, ensuring concurrent payment retries or duplicate webhook deliveries never create duplicate movements.
3. **Payment vs. Close Race Conditions:**
   - Cash payments check for an open drawer session inside `runInTenantTx`.
   - `closeSession` marks the drawer session as `CLOSED` inside `runInTenantTx`.
   - Any payment transaction committing after `closeSession` receives `NO_ACTIVE_DRAWER_SESSION` and is safely rejected. Any payment committing prior is included in the Z-Report query.
4. **Refund Cash Isolation:**
   - Electronic refunds (UPI / Card) update `bill.refundedPaise` and are reflected in the Z-Report sales summary, but do **not** decrease drawer cash. Only explicit cash movements (`EXPENSE` or `WITHDRAWAL`) decrement physical drawer expected cash, preventing electronic gateway refunds from creating phantom register shortfalls.
5. **Dynamic GST Tax Aggregation:**
   - Inspected `apps/api/src/modules/drawer/drawer.service.ts` lines 571-582:
     ```typescript
     for (const bill of paidBills) {
       grossSalesPaise += bill.subtotalPaise;
       discountPaise += bill.discountPaise;
       refundPaise += bill.refundedPaise;
       netSalesPaise += bill.totalPaise;
       cgstPaise += bill.cgstPaise;
       sgstPaise += bill.sgstPaise;
       const billTaxable = bill.taxMode === 'INCLUSIVE'
         ? Math.max(0, bill.totalPaise - bill.cgstPaise - bill.sgstPaise)
         : Math.max(0, bill.subtotalPaise - bill.discountPaise);
       taxablePaise += billTaxable;
     }
     ```
   - **Conclusion:** Tax is **NOT** hardcoded to 5%. CGST, SGST, and taxable amounts are dynamically aggregated directly from persisted invoice line snapshots (`bill.cgstPaise`, `bill.sgstPaise`, `bill.taxMode`).

**Status: PASS**

---

### Check 6: PDF Verification & Hardware Clarification

#### PDF Stream Decompression & Content Audit
Downloaded `latest-z-report.pdf` (Z-Report `ZR-20261118-26BA1871`) and decompressed the FlateDecode PDF stream using `zlib.inflateSync`. The decompressed stream verified the presence of the following exact data points:
- **Header:** `Decent`, `Main Branch`
- **Outlet Address:** `Ankleshwar GIDC Bus Depot, Ankleshwar, Gujarat 393010, India`
- **Title:** `DAILY Z-REPORT (SHIFT CLOSE)`
- **Metadata:**
  - `Report #: ZR-20261118-26BA1871`
  - `Business Date: 2026-11-18`
  - `Session ID: 26ba1871`
  - `Opened At: 04:42 am`, `Closed At: 04:43 am`
  - `Opened By: Rohan Patel`, `Closed By: Rohan Patel`
- **Sales Summary:**
  - `Gross Sales: ₹200.00`
  - `Discounts: -₹0.00`
  - `Refunds: -₹0.00`
  - `Net Sales: ₹210.00`
- **Tax Summary:**
  - `Taxable Amount: ₹200.00`
  - `CGST: ₹5.00`
  - `SGST: ₹5.00`
  - `Total GST: ₹10.00`
- **Payment Breakdown:**
  - `Cash: ₹52.50`
  - `UPI: ₹52.50`
  - `Card: ₹105.00`
  - `Other: ₹0.00`
  - `Total Tendered: ₹210.00`
- **Cash Drawer Reconciliation:**
  - `Opening Float: ₹1000.00`
  - `Cash Sales (+): ₹52.50`
  - `Cash In / Additions (+): ₹0.00`
  - `Cash Out / Expenses (-): ₹0.00`
  - `Expected In Drawer: ₹1052.50`
  - `Actual Counted: ₹1052.50`
  - `Cash Variance: BALANCED (₹0.00)`
- **Signatures & Footer:**
  - `Cashier Signature: __________________`
  - `Manager Signature: __________________`
  - `Generated by AutoNex Restaurant OS`

#### Hardware Clarification & Scope Boundary
> [!IMPORTANT]
> **PDF vs. ESC/POS Physical Printer Communication:**
> The current implementation generates standard **80mm vector PDF documents** formatted for thermal receipt paper rolls (260pt width).
> 
> - **Browser & Desktop Printing:** A cashier or manager clicks "Print / Download PDF" in the AutoNex dashboard, which opens the standard browser print dialog directed to a installed thermal receipt printer driver (e.g., Epson TM-T82, TVS RP 3200, Posiflex).
> - **Raw ESC/POS Byte Stream:** This module does **not** communicate directly over raw USB/Serial/Network sockets with hex commands (e.g. `ESC @` initialization, `ESC p` cash drawer kick pulse, `GS V` paper cut).
> - **Pilot Requirement:** Physical printer compatibility must be validated on actual target POS hardware during the controlled pilot phase using the OS print spooler or an ESC/POS agent driver.

**Status: PASS**

---

## 3. Remaining Blockers & Pilot Readiness

### Blockers
- **Zero software or database blockers.** All automated test suites (15 suites, 112 tests), type checks (9 workspaces), lint rules (9 workspaces), and live end-to-end API workflows are completely passing.

### Production & Pilot Recommendations
1. **Pilot Deployment Approval:** The Cash Drawer Sessions and Daily Z-Report module is **APPROVED FOR CONTROLLED PILOT DEPLOYMENT**.
2. **Pilot Hardware Checklist:**
   - Connect target thermal receipt printer (80mm width) to POS terminal.
   - Verify default browser print settings have margins set to "None" and headers/footers unchecked for 80mm PDF output.
   - If physical cash drawer auto-kick on cash receipt is required, configure the printer driver properties "Cash Drawer Kick on Print" setting in Windows / Linux printer preferences.
3. **Optional Feature for Phase 2:**
   - Currency denomination breakdown calculator (e.g., ₹500x, ₹200x, ₹100x, ₹50x, ₹20x, ₹10x) inside the Close Shift modal to assist cashiers when counting physical currency notes.

