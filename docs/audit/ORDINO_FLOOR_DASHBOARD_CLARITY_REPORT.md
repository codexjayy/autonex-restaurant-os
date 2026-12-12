# ORDINO — Floor Dashboard Data Cleanup & User-Friendly Redesign Report

**Date:** 2026-12-12  
**Route:** `/dashboard/floor`  
**Target Outlet Investigated:** `Decent — Main Branch` (`299e8892-02c1-4a32-97cb-5caeb46e3b2e`)  
**Scope:** Root-cause investigation of suspicious floor data, non-destructive cleanup, table-grouped Ready-to-Serve redesign, human-readable durations, clear table vs. KOT counters, contextual Status Guide, and 4-viewport / 4-role browser verification.

---

## 1. Root-Cause Investigation of Suspicious Floor Data

Direct read-only inspection of PostgreSQL (`restaurant_tables`, `dining_sessions`, `orders`, `bills`, `payment_allocations`) traced every anomaly visible in the original screenshots:

| Observed Anomaly                                                                                                     | Database Evidence                                                                                                                                                                                                                                                                                               | Root Cause Classification                                                                                                                                                                                                                                                                                         |
| :------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`16` Ready to Serve alerts** showing `Table T1` (2x), `Table T3` (6x), `REP-07fffbe0` (6x), `T01` (1x), `T05` (1x) | All 16 `READY` orders were created on `2026-11-18`–`2026-11-19` (`33,153–34,398 min` old) with `session_status = 'CLOSED'`. 14 of 16 belonged to deactivated tables (`is_active = false`), e.g. `"Mobile Order Test - Less spicy"` (`T1`) and `"Dine-in Round 1 from Waiter Sunil"` (`REP-07fffbe0`).           | **Frontend bug + Stale historical KOTs:** `deriveReadyToServeAlerts()` in `floor-sync.ts` looped over all `READY` KDS tickets without verifying that the ticket belonged to an active floor table (`tableById.has(ticket.tableId)`) and its currently open session (`tbl.activeSession.id === ticket.sessionId`). |
| **`T-PH5-3832` & `T-QCK-4752`** appearing on the Floor                                                               | Created on `2026-11-19` during Phase 5 & quick-billing tests; they occupied slots 11 and 12 of the 12 active tables alongside `T01`–`T10`.                                                                                                                                                                      | **Test table names left active** (holding real historical orders/bills — could not be deleted, safely renamed).                                                                                                                                                                                                   |
| **Extreme durations (`3102m`, `33148m`)**                                                                            | `T-QCK-4752` session opened `2026-11-19T14:28:54Z` (`33,158 min` = ~23 days). `T01`–`T10` sessions opened `2026-12-10` (`3,112–3,312 min` = ~2.2 days). Six of them (`T01`, `T06`–`T10`) had 100% of split-bill child shares `PAID` before the Step 14 parent auto-settlement fix; `T05` was already `SETTLED`. | **Stale unclosed test sessions + raw-minute UI formatting (`${elapsedMin}m active`).**                                                                                                                                                                                                                            |
| **Conflicting/additional historical records**                                                                        | `Main Branch` has `74` inactive (`is_active = false`) legacy/test tables (`T1`–`T9`, `TT-*`, `REP-*`, `T-PH5-*`, `T-QCK-*`) preserved in PostgreSQL for referential integrity with historical orders/sessions.                                                                                                  | **Archived test records (preserved, excluded from live floor).**                                                                                                                                                                                                                                                  |

---

## 2. Safe Non-Destructive Data Cleanup Applied (`Main Branch`)

Executed inside a single PostgreSQL transaction (`cleanup_floor_main_branch.cjs`) with **zero `DELETE` statements** — 100% of tables, sessions, orders, bills, payments, and audit logs were preserved:

1. **Renamed all 12 active tables in-place** (`T01`–`T10`, `T-PH5-3832`, `T-QCK-4752` → **`Table 01` through `Table 12`**; moved `Table 11` and `Table 12` to `Main Dining`), preserving all UUIDs, QR tokens, sessions, orders, and bills.
2. **Reconciled 6 fully-paid split-bill sessions** (`T01`, `T06`, `T07`, `T08`, `T09`, `T10` where `paid_children === total_children === 2`): marked parent bill `PAID`, closed session (`CLOSED`), and returned table status to `AVAILABLE`.
3. **Closed 2 already-completed/empty sessions:** `T05` (already `SETTLED`, all bills `PAID`) and `T-PH5-3832` (`ACTIVE`, `0` orders, `0` bills) → `CLOSED`, tables returned to `AVAILABLE`.
4. **Honest Preservation of Unpaid Bills:** `Table 02`, `Table 03`, `Table 04`, and `Table 12` still hold genuine unpaid `OPEN` bills (`INV-202612-00060/61/62`, `INV-202612-00040`, `INV-202612-00041`, `INV-202612-00078`) and were **intentionally kept in `BILL_REQUESTED`** rather than silently discarded.
5. **16 Historical `READY` KOTs:** Preserved untouched in `orders`; excluded from live Floor alerts via the `deriveReadyToServeAlerts()` active-session fix.

**Resulting `Main Branch` Floor State:** Exactly **12 tables (`Table 01`–`Table 12`)** — `8 Available`, `0 Occupied`, `4 Bill Requested`, `0 Settled`, `0 Ready KOTs`.

---

## 3. UI & Code Changes

| File                                                                                                                                | Changes Made                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| :---------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [apps/web/src/features/floor/lib/floor-sync.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/features/floor/lib/floor-sync.ts) | • Fixed `deriveReadyToServeAlerts()` to include **only** `READY` tickets belonging to an active floor table and its currently open dining session (`tbl.activeSession.id === ticket.sessionId`), with order-ID deduplication.<br>• Added `groupReadyToServeAlertsByTable()` to group multiple ready KOTs under a single table card while keeping each KOT independently actionable.<br>• Added `formatReadableDuration()` (`< 1 min`, `12 min`, `1 hr 20 min`, `2 days+` with `isStale` flag for sessions open > 12h/24h).<br>• Added `formatKitchenStatusLabel()` (`Queued`, `Accepted`, `Cooking`, `Ready at Pass`, `Served`) so staff never see raw technical enum strings.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| [apps/web/src/app/dashboard/floor/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/floor/page.tsx)         | • Added a clean 6-card **Summary Row** clearly separating **Table counts** (`Total Tables`, `Available`, `Occupied`, `Bill Requested`, `Settled`) from **Kitchen ticket counts** (`Ready KOTs` + `"Across N table(s)"`).<br>• Added a collapsible **Status Guide** explaining `Available`, `Occupied`, `Bill Requested`, `Settled`, `Ready to Serve`, and when `Reset Table` is allowed.<br>• Redesigned **Ready to Serve** to group tickets by table with the clear helper subtitle _"These orders are ready at the kitchen pass and need to be delivered to guests."_, showing KOT #, Add-On round, item count/summary, readable ready age, and **one `Mark Served` button per individual KOT**.<br>• Separated `Settled` into its own counter and filter tab (`All Tables`, `Available`, `Occupied`, `Bill Requested`, `Settled`, `Ready to Serve`).<br>• Simplified table cards with clear table names (`Table 01`–`Table 12`), status tooltips, separate `N KOT Ready` pickup badge (never mixed with table status), readable durations (with subtle `Review` tag for > 12h open sessions), guest count only when present, active KOT count, running bill amount (permission-gated), and clear action labels (`Add Items`, `Seat Table`, `Mark Served`, `View Bill`, `Settle Bill`, `Reopen`, `Reset Table`). Zero internal UUIDs displayed. |

---

## 4. Browser, Role & Operational Flow Verification

Verified via Playwright Chromium (`verify_floor_redesign.cjs`) against live `http://localhost:3000` + `http://localhost:4000/api/v1`:

### 4.1 Responsive Matrix (`Decent — Main Branch`)

| Viewport       | Overflow | Tables Rendered |      Table Names      | Ghost Ready Alerts | Raw `NNNNm` Durations | Test Table Names | Console / Hydration Errors |
| :------------- | :------: | :-------------: | :-------------------: | :----------------: | :-------------------: | :--------------: | :------------------------: |
| **1440 × 900** |  `0px`   |      `12`       | `Table 01`–`Table 12` |   `0` (`false`)    |     `0` (`false`)     |  `0` (`false`)   |         `0` / `0`          |
| **1280 × 800** |  `0px`   |      `12`       | `Table 01`–`Table 12` |   `0` (`false`)    |     `0` (`false`)     |  `0` (`false`)   |         `0` / `0`          |
| **1024 × 768** |  `0px`   |      `12`       | `Table 01`–`Table 12` |   `0` (`false`)    |     `0` (`false`)     |  `0` (`false`)   |         `0` / `0`          |
| **390 × 844**  |  `0px`   |      `12`       | `Table 01`–`Table 12` |   `0` (`false`)    |     `0` (`false`)     |  `0` (`false`)   |         `0` / `0`          |

### 4.2 End-to-End Operational Flow Verification (Disposable Test Tenant — Cleaned Up Afterward)

| Scenario                                   | Verified Behavior                                                                                                                                                                                 |  Result  |
| :----------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------: |
| **Status Guide**                           | Clicking `Status Guide` reveals clear explanations of all 5 statuses and the `Reset Table` rule                                                                                                   | **PASS** |
| **Multiple KOTs on One Table**             | 2 `READY` KOTs on `Table 1` grouped into **1 table group (`readyGroups: 1`, `readyKots: 2`)** with helper text _"These orders are ready at the kitchen pass and need to be delivered to guests."_ | **PASS** |
| **Individual KOT `Mark Served`**           | Clicking `Mark Served` on KOT #1 cleared only KOT #1 (`readyKots: 2 → 1`, table group stayed active for KOT #2); clicking `Mark Served` on KOT #2 cleared the Ready to Serve section completely   | **PASS** |
| **Bill Requested & Settled → Reset Table** | `Table 2` showed `Bill Requested`; `Table 3` showed `Settled` after Cash payment; clicking `Reset Table` transitioned `Table 3` back to `Available`                                               | **PASS** |
| **Offline Polling Fallback**               | Simulating browser offline immediately displayed `floor-offline-banner` (_"5-second polling fallback is active"_)                                                                                 | **PASS** |

### 4.3 Role-Based Access Verification (`1280×800`)

| Role        | Tables Visible | `Add Items` Visible |     `Settle Bill` Visible     | Horizontal Overflow | Console Errors |
| :---------- | :------------: | :-----------------: | :---------------------------: | :-----------------: | :------------: |
| **OWNER**   |      `12`      |         Yes         |              Yes              |        `0px`        |      `0`       |
| **MANAGER** |      `12`      |         Yes         |              Yes              |        `0px`        |      `0`       |
| **CASHIER** |      `12`      |         Yes         |              Yes              |        `0px`        |      `0`       |
| **WAITER**  |      `12`      |         Yes         | **No** (correctly restricted) |        `0px`        |      `0`       |

### 4.4 Visual Proof Screenshots

- `Main Branch` Desktop `1440×900`: `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\floor_redesign_main_1440x900.png`
- `Main Branch` Laptop `1280×800`: `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\floor_redesign_main_1280x800.png`
- `Main Branch` Tablet `1024×768`: `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\floor_redesign_main_1024x768.png`
- `Main Branch` Mobile `390×844`: `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\floor_redesign_main_390x844.png`
- Status Guide Expanded `1440×900`: `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\floor_redesign_guide_1440x900.png`
- Grouped Multi-KOT Ready to Serve + All 4 Table States `1440×900`: `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\floor_redesign_grouped_ready_1440x900.png`

---

## 5. Static & Safety Verification

| Check                        | Command                                                                                                                                            | Result                                                                                                         |
| :--------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| **Web Typecheck**            | `pnpm --filter @autonex/web typecheck`                                                                                                             | **PASSED** (`0` errors)                                                                                        |
| **Web ESLint**               | `pnpm --filter @autonex/web lint`                                                                                                                  | **PASSED** (`0` errors; 12 pre-existing `no-explicit-any` warnings in unrelated `offline`/`sw-provider` files) |
| **Backend / Billing Safety** | Zero changes to backend authorization, payment calculations, billing logic, or order edit/cancel restrictions; zero destructive database deletions | **PRESERVED**                                                                                                  |
