# ORDINO — Kitchen Display System (KDS) Cleanup & UX Redesign Report

**Date:** 2026-12-12  
**Route:** `/dashboard/kds`  
**Target Outlet Investigated:** `Decent — Main Branch` (`299e8892-02c1-4a32-97cb-5caeb46e3b2e`)  
**Scope:** Root-cause database investigation of `135 Active Tickets` and `35531m` timers, safe active-session KDS filtering without deleting historical orders, subscription banner suppression on KDS, simplified kitchen toolbar & high-contrast ticket cards, readable timers, and desktop/tablet/touch + role verification.

---

## 1. Root-Cause Investigation of Incorrect KDS Data

Direct read-only PostgreSQL inspection (`inspect_kds_data.cjs`) traced all **135** open KDS tickets on `Decent — Main Branch`:

| Category                                                                                | Ticket Count | Database Evidence                                                                                                                                                                                                                                                                                                                                                                          | Classification                                                    |
| :-------------------------------------------------------------------------------------- | :----------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------- |
| **`CLOSED` session orders** (`NEW`, `READY`, `ACKNOWLEDGED`)                            |   **115**    | `50 NEW` (active tables) + `48 NEW` (deactivated tables) + `14 READY` (deactivated tables) + `2 READY` (active tables) + `1 ACKNOWLEDGED` (deactivated table), created `2026-11-18`–`2026-12-11` (`up to 34,418 min` old). Included test notes `"Mobile Order Test - Less spicy"` (2), `"Add-on round test"` (7), `"Dine-in Round 1 from Waiter Sunil"` (7), `"Phone A/B Concurrent"` (7). | **Backend KDS query bug + Historical closed-session test orders** |
| **Deactivated-table (`is_active = false`) orders** (`ACTIVE`/`SETTLED` legacy sessions) |    **15**    | `14 NEW` (Nov 19, `33,370 min`) + `1 PREPARING` on deactivated `T4` from `2026-11-17T23:13:27Z` (**`35,534 min` = `35531m` in screenshot!**).                                                                                                                                                                                                                                              | **Backend KDS query bug + Deactivated legacy test tables**        |
| **Live active-table, open-session orders**                                              |    **5**     | `Table 02` (`KOT #124`), `Table 03` (`KOT #113`), `Table 04` (`KOT #114`), and `Table 12` (`KOT #107` Round 1 + `KOT #130` Add-On Round 2 — legitimate 2-round table, not duplicates). Zero `"Mobile Order Test"` or `"Add-on round test"` notes.                                                                                                                                          | **Legitimate open-session records (preserved intact)**            |

**Exact Code Root Cause:** `KitchenService.getKdsBoard()` in [kitchen.service.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/kitchen/kitchen.service.ts#L179-L215) queried `kitchenStatus: { in: ['NEW', 'ACKNOWLEDGED', 'PREPARING', 'READY'] }` across the entire outlet without excluding orders belonging to `CLOSED` dining sessions or deactivated (`isActive = false`) tables.

---

## 2. Safe Data & Backend Fix (Zero Deletions)

- Updated `KitchenService.getKdsBoard()` in [apps/api/src/modules/kitchen/kitchen.service.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/kitchen/kitchen.service.ts#L179-L215) to scope open KDS tickets with `liveSessionFilter`:
  - `session.status !== 'CLOSED'`
  - `session.tableId === null` (preserves Counter/Takeaway orders) **OR** `session.table.isActive === true`
  - Incremental `?since=` polling continues returning terminal `SERVED`/`CANCELLED` transitions so cards clear immediately on live updates; `includeServed` (Recall drawer) still surfaces served tickets from the last 45 minutes.
- **Zero orders, KOTs, bills, payments, or audit logs were deleted.** Active KDS tickets on `Main Branch` dropped cleanly from **135 → 5**.

---

## 3. UI & UX Redesign Changes

| File                                                                                                                                            | Changes Made                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| :---------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [apps/web/src/components/dashboard-shell.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/components/dashboard-shell.tsx#L217-L234)       | Added optional `hideSubscriptionBanner?: boolean` prop (default `false`) so `/dashboard/kds` suppresses irrelevant Grace Period / subscription renewal banners without altering backend subscription enforcement or owner/admin screens.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| [apps/web/src/features/kds/lib/kds-sync.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/features/kds/lib/kds-sync.ts#L137-L186)           | • Hardened `computeElapsedMinutes()` for missing/invalid timestamps (never negative or `NaN`).<br>• Added `formatKdsElapsedDuration()` (`< 1 min`, `5 min`, `18 min`, `1 hr 20 min`, `2 days+` with `isStale` flag).<br>• Added `formatTicketReceivedTime()` (`8:45 PM`) and `canManageKitchenStock()` (`Permissions.MENU_WRITE`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [apps/web/src/features/kds/components/kds-header.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/features/kds/components/kds-header.tsx) | • Clear labeled controls: Station tabs (`All Stations`, `Main Kitchen`, `Bar`, `Tandoor`, `Dessert`, `Pizza`), `N Open Tickets` pill, `Sound On` / `Muted` toggle, `Keep Awake` (Screen Wake Lock API when supported), permission-gated `Stock` link, `Recall (N)` button.<br>• Moved secondary controls (`Test New-Order Sound`, `Theme: Light / Dark / High Contrast`, `Fullscreen Kitchen Mode`, `Show Kitchen Guide`) into a clean `Display` menu.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| [apps/web/src/app/dashboard/kds/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/dashboard/kds/page.tsx)                         | • Passed `hideSubscriptionBanner` to `DashboardShell`.<br>• Station-scoped status filter counts (`All Open`, `New Orders`, `Preparing`, `Ready`) + `Live Connected` badge + `Sync` button.<br>• Collapsible 6-step **Kitchen Workflow Guide** (`NEW`, `ACKNOWLEDGE`, `PREPARING`, `MARK READY`, `READY`, `MARK SERVED`).<br>• High-contrast Ordino ticket cards (navy/orange/white default with Dark & High-Contrast options): status color accent top-bar, large bold `KOT #`, `Round` / orange `ADD-ON` badge, `Table N` + **`N KOTs` visual connection pill** when multiple rounds are open on one table (without merging independent KOTs), received time, readable elapsed timer, prominent `2×` item quantity badges, dietary pills, modifiers, highlighted customer notes, large `min-h-[44px]` touch buttons (`Acknowledge`, `Start Preparing`, `Mark Ready`, `Mark Served`), and `Print` button (`KotPrintModal`). Zero internal IDs/UUIDs displayed. |

---

## 4. Browser, Role & Operational Flow Verification

Verified via Playwright Chromium (`verify_kds_redesign.cjs` + `verify_kds_stock_btn.cjs`) against live `http://localhost:3000` + `http://localhost:4000/api/v1`:

### 4.1 Responsive Matrix (`Decent — Main Branch`)

| Viewport                       | Overflow |    Open Tickets     | Grace Period Banner | Raw `NNNNm` Timers | Test Note Leaks | Multi-KOT Table Badge (`2 KOTs`) | Stock Link Visible |
| :----------------------------- | :------: | :-----------------: | :-----------------: | :----------------: | :-------------: | :------------------------------: | :----------------: |
| **1440 × 900** (Desktop)       |  `0px`   | `5` (down from 135) |  Hidden (`false`)   |   `0` (`false`)    |  `0` (`false`)  |    Yes (`Table 12 · 2 KOTs`)     |    Yes (`true`)    |
| **1280 × 800** (Kitchen Touch) |  `0px`   |         `5`         |  Hidden (`false`)   |   `0` (`false`)    |  `0` (`false`)  |               Yes                |        Yes         |
| **1024 × 768** (Tablet)        |  `0px`   |         `5`         |  Hidden (`false`)   |   `0` (`false`)    |  `0` (`false`)  |               Yes                |        Yes         |

### 4.2 Live KDS Operational Flows (Disposable Test Tenant — Cleaned Up Afterward)

| Scenario                                           | Verified Behavior                                                                                                                                                                             |  Result  |
| :------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------: |
| **New + Add-On Rounds on Same Table**              | Round 1 (`2× Paneer Tikka Masala`, Main Kitchen) + Add-On Round 2 (`3× Fresh Lime Soda`, Bar) on `Table 1` displayed independently with `2 KOTs` visual connection badge & `ADD-ON · R2` pill | **PASS** |
| **Station Filtering**                              | Clicking `Bar` filtered to `1` ticket; clicking `All Stations` restored `2` tickets                                                                                                           | **PASS** |
| **Sound Toggle**                                   | `Sound On` toggled cleanly to `Muted` and back to `Sound On`                                                                                                                                  | **PASS** |
| **Kitchen Workflow Guide**                         | `Display → Show Kitchen Guide` rendered all 6 plain-English workflow definitions                                                                                                              | **PASS** |
| **KOT Printing**                                   | Clicking Print opened `KotPrintModal` cleanly with `KOT #1` thermal layout                                                                                                                    | **PASS** |
| **Full Ticket Lifecycle**                          | `Acknowledge → Start Preparing → Mark Ready → Mark Served` updated card statuses live and moved `KOT #1` into `Recall (1)` (`afterServeCount: 1`)                                             | **PASS** |
| **Offline & Reconnect Fallback**                   | Browser offline triggered `kds-offline-banner` (_"automatic 4-second polling is active"_) and recovered cleanly on reconnect                                                                  | **PASS** |
| **Roles Verified (`KITCHEN`, `OWNER`, `MANAGER`)** | `KITCHEN` landed on `/dashboard/kds`; all 3 roles saw zero Grace Period banner and `0px` overflow                                                                                             | **PASS** |

### 4.3 Visual Proof Screenshots

- `Main Branch` Desktop `1440×900` (with `Stock` button & 5 live tickets): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\kds_redesign_main_1440x900.png`
- `Main Branch` Tablet `1024×768`: `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\kds_redesign_main_1024x768.png`
- Live `KITCHEN` Role (New + Add-On rounds on Table 1) `1440×900`: `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\kds_redesign_live_kitchen_1440x900.png`
- Live `KITCHEN` Role (`PREPARING` + `NEW` + Kitchen Workflow Guide) `1440×900`: `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\kds_redesign_preparing_1440x900.png`

---

## 5. Static, Unit & Remaining Observations

| Check                         | Command                                                  | Result                                                                                       |
| :---------------------------- | :------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| **API Typecheck**             | `pnpm --filter @autonex/api typecheck`                   | **PASSED** (`0` errors)                                                                      |
| **Web Typecheck**             | `pnpm --filter @autonex/web typecheck`                   | **PASSED** (`0` errors)                                                                      |
| **Web ESLint**                | `pnpm --filter @autonex/web lint`                        | **PASSED** (`0` errors; 12 pre-existing warnings in unrelated `offline`/`sw-provider` files) |
| **KDS Backend Security Jest** | `pnpm --filter @autonex/api test -- phase4-kds-security` | **PASSED** (`1/1` suite, `8/8` tests)                                                        |

**Remaining Non-Blocking Dev-DB Note:** The 5 remaining open tickets on `Decent — Main Branch` (`Table 02`, `03`, `04`, `12`) correspond directly to the 4 tables with genuine unpaid `OPEN` bills preserved from earlier dev runs (displaying clean readable `2 days+` / `23 days+` timers). They will clear naturally once those bills are settled or marked served during normal operations.
