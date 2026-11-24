# ORDINO / AutoNex Restaurant OS — Phase 3: Offline-First & Hardware Engine Report

**Brand:** ORDINO — Powered by AutoNex Technologies  
**Target:** Best-in-Class Multi-Tenant Restaurant POS SaaS (Indian F&B Market)  
**Phase Completed:** Phase 3 — Offline-First & Hardware Engine  
**Date:** November 24, 2026  
**Quality Status:** **ALL QUALITY GATES PASSED (Typecheck, Lint, Tests, Format)**  

---

## 1. Executive Summary

Phase 3 delivers a production-grade, enterprise-resilient offline-first POS architecture and comprehensive ESC/POS hardware engine. Built for the rigorous connectivity constraints of Indian commercial kitchens and high-throughput dining environments, the POS maintains zero downtime during internet outages:

1. **Offline Operations:** Waiters and cashiers can take orders, punch KOTs, record payments, and transfer tables without internet connectivity.
2. **Deterministic Sync Engine:** Client-side IndexedDB outbox queue with UUID mutation IDs and cryptographically sound idempotency keys, replayed with exponential backoff and automated conflict resolution.
3. **Multi-Protocol ESC/POS Hardware Layer:** Native thermal receipt & KOT builders supporting 58mm and 80mm paper widths, Hindi/Gujarati monochrome raster bitmap rendering, cash drawer solenoid kick pulses (`ESC p 0 25 250`), WebUSB, WebBluetooth, raw TCP port 9100 network printing, HID barcode/QR scanner listeners, and real-time secondary monitor Customer-Facing Displays (CFD).
4. **Local LAN Fallback Relay:** Lightweight zero-dependency Node.js service (`scripts/lan-relay.cjs`) enabling direct LAN printing and local KDS SSE broadcasting even when cloud access is severed.

---

## 2. Architecture & Components Delivered

### 2.1 Shared Engine (`packages/shared`)
- **`packages/shared/src/escpos.ts`**:
  - `EscPosBuilder`: Full low-level ESC/POS byte sequence builder (bold, font sizing, alignments, line feeds, cut commands, 2D QR codes).
  - `generateThermalReceiptEscPos`: Formats compliant Indian GST receipts with integer-paise CGST/SGST/IGST breakdown, itemized modifiers, discounts, and payment mode stamps for 58mm (32 chars) and 80mm (48 chars).
  - `generateThermalKotEscPos`: Formats high-visibility kitchen tickets with large table/token numbers, server names, modifiers, and preparation instructions. Handles duplicate and cancellation tickets.
  - `generateCashDrawerKickCommand`: Emits RJ11 solenoid kick pulse bytes (`0x1b, 0x70, 0x00, 0x19, 0xfa`).
  - `generateThermalZReportEscPos`: End-of-day register closure report with cash in drawer, UPI totals, tax breakdown, and void summary.
  - `rasterizeTextToMonochromeBitmap`: 1-bit monochrome raster bitmap encoder (`GS v 0`) providing native font fallback for Indic scripts (Hindi, Gujarati, Marathi) on thermal printers lacking Indian character ROM tables.
- **`packages/shared/src/offline-sync.ts`**:
  - `OfflineMutationType`: `CREATE_ORDER`, `FIRE_KOT`, `RECORD_PAYMENT`, `TRANSFER_TABLE`, `DRAWER_TRANSACTION`.
  - `MutationSyncStatus`: `QUEUED`, `SYNCING`, `SYNCED`, `CONFLICT`, `FAILED`.
  - `ConflictResolutionStrategy`: Server-authoritative conflict resolution with automatic idempotent deduplication for already-processed mutations.
  - Unit test suite: `packages/shared/src/escpos.spec.ts` (6 tests) & `packages/shared/src/offline-sync.spec.ts` (5 tests).

### 2.2 Database Schema & Security (`prisma/schema.prisma` & `packages/database`)
- **New Enums:**
  - `PrinterConnectionType`: `USB`, `BLUETOOTH`, `NETWORK`, `BROWSER`.
  - `PaperWidth`: `WIDTH_58MM`, `WIDTH_80MM`.
  - `PrinterStation`: `BILLING`, `MAIN_KITCHEN`, `BAR`, `DESSERT`, `CUSTOM`.
- **New Model:**
  - `PrinterDevice`: Scoped strictly to `tenantId` and `outletId`, tracking IP address, port, default receipt/KOT routing, and metadata.
- **Row-Level Security (RLS):**
  - Added `printer_devices` table to `strict_tenant_tables` in `prisma/rls-policies.sql`.
  - Added `PrinterDevice` to `TENANT_SCOPED_MODELS` in `@autonex/database/tenant-guard.ts`.
- **Permissions (`@autonex/permissions`):**
  - Added `PRINTER_READ`, `PRINTER_MANAGE`, `DRAWER_KICK` to permissions catalog and role matrices (assigned to Owner, Manager, Cashier).

### 2.3 API Modules (`apps/api`)
- **Printers Module (`apps/api/src/modules/printers/`)**:
  - `PrintersService` & `PrintersController`: CRUD operations for outlet printer registries, default routing configuration, dynamic test print payload generation (`generateTestPrint`), and audited drawer kick command dispatch (`kickCashDrawer`).
  - Unit tests: `apps/api/test/printers.service.spec.ts` (5 tests passing).
- **Offline Sync Module (`apps/api/src/modules/sync/`)**:
  - `OfflineSyncService` & `OfflineSyncController`:
    - `GET /sync/bootstrap`: Downloads offline snapshot (active menus, modifier groups, tables, tax rules, printer devices, and staff PIN hashes).
    - `POST /sync/batch`: Replays offline mutations inside PostgreSQL tenant transactions (`runInTenantTx`), validating idempotency keys and resolving race conditions.
  - Unit tests: `apps/api/test/offline-sync.service.spec.ts` (5 tests passing).
  - Chaos resilience tests: `apps/api/test/chaos-offline-sync.spec.ts` (4 scenarios passing).

### 2.4 Progressive Web App & Offline Client (`apps/web`)
- **PWA Infrastructure**:
  - `apps/web/public/manifest.json` & `apps/web/public/manifest.webmanifest`: Standalone PWA manifest with shortcut links to POS, Waiter, KDS, and Billing terminals.
  - `apps/web/public/sw.js`: Service worker with precaching for core assets, stale-while-revalidate for menu/table bootstrap snapshots, and network-first sync endpoints.
  - `apps/web/public/offline.html`: Custom branded offline standby screen.
  - `apps/web/src/providers/sw-provider.tsx`: Service worker lifecycle registration hook.
- **Client Offline Engine**:
  - `apps/web/src/features/offline/lib/indexed-db.ts`: IndexedDB engine storing `menu_items`, `tables`, `settings`, `outbox`, and `local_kots`.
  - `apps/web/src/features/offline/lib/sync-manager.ts`: Background synchronization runner with online/offline event listeners and exponential backoff retry.
  - `apps/web/src/features/offline/hooks/use-offline-sync.ts`: React hook exposing sync status, outbox counts, and manual trigger action.
  - `apps/web/src/features/offline/components/sync-status-badge.tsx`: Live visual status badge mounted on Dashboard header and POS top bar (Online / Offline / Syncing / Conflict).

### 2.5 Hardware Web Drivers & Interfaces (`apps/web`)
- **`apps/web/src/features/hardware/lib/`**:
  - `web-usb-printer.ts`: WebUSB driver interfacing with vendor class printers (`filters: [{ classCode: 7 }]`).
  - `web-bluetooth-printer.ts`: WebBluetooth mobile printer driver for 2-inch/3-inch belt printers (`service: 0xE7810A71-...` / `000018f0-...`).
  - `network-printer.ts`: Raw TCP Port 9100 network printer bridge via local LAN relay.
  - `barcode-scanner.ts`: Keyboard wedge listener with character timing heuristics (<50ms inter-key delay) capturing UPC/EAN barcodes and table QR codes.
  - `customer-display.ts`: Multi-window BroadcastChannel CFD manager.
- **Hardware Screens**:
  - `apps/web/src/app/dashboard/settings/printers/page.tsx`: Complete printer management screen with connection selector, station routing, one-click ESC/POS test print diagnostic, drawer kick trigger, and barcode scanner test input.
  - `apps/web/src/app/cfd/page.tsx`: Full-screen secondary monitor Customer-Facing Display featuring high-contrast bill lines, tax totals, discount badges, and dynamic UPI QR code (`upi://pay?...`).
- **End-to-End Test Suite**:
  - `apps/web/e2e/phase-3-offline-hardware.spec.ts`: Playwright automated tests covering PWA manifest, offline fallback, printer settings UI, CFD layout, and sync status badge rendering.

### 2.6 Local LAN Fallback Relay & Runbooks
- **`scripts/lan-relay.cjs`**: Zero-dependency Node.js daemon running on port 4001:
  - Raw TCP 9100 socket forwarder to physical receipt/kitchen printers.
  - Local Server-Sent Events (SSE) broadcaster for zero-cloud offline KDS ticket delivery.
- **`docs/architecture/LOCAL_LAN_FALLBACK_RELAY.md`**: Complete network topology, message flow sequence diagram, and Windows/Linux startup scripts.
- **`docs/architecture/HARDWARE_TEST_CHECKLIST.md`**: Systematic physical hardware verification checklist for on-site deployment engineers.

---

## 3. Chaos & Resilience Testing Scenarios

Verified in `apps/api/test/chaos-offline-sync.spec.ts`:

| Test ID | Scenario | Injected Condition | Expected Behavior | Result |
|---|---|---|---|---|
| **CHAOS-01** | Mid-Order Network Drop | Disconnected before server ack; client retries 2x with same idempotency key | Server creates order on first try; subsequent retries skip creation and return existing order without duplicates | **PASS** |
| **CHAOS-02** | Double-Tap Rapid Fire | Two identical order submissions received within 5ms | Unique constraint / idempotency gate resolves race; exactly 1 order committed | **PASS** |
| **CHAOS-03** | Mid-Payment Drop | Network cuts out during bill settlement; client resends payment mutation | First payment settles bill; replayed mutation detects settled state and prevents double payment or duplicate drawer entries | **PASS** |
| **CHAOS-04** | Table Transfer Race | Two handhelds attempt to transfer different sessions into Table 5 simultaneously | First device claims Table 5; second device receives explicit `CONFLICT` response (`Target table is already occupied`) | **PASS** |

---

## 4. Hardware Verification & Disclaimer

> [!WARNING]
> ### PHYSICAL HARDWARE NOTICE
> Software protocols, binary byte sequences, ESC/POS formatters, and network bridges have been validated with automated unit tests and mock socket servers. Physical hardware interactions with actual thermal printers, cash drawers, and barcode scanners are classified as **NOT TESTED ON PHYSICAL HARDWARE**.
> 
> Technicians must follow the documented verification protocol in [`docs/architecture/HARDWARE_TEST_CHECKLIST.md`](file:///d:/AutoNex%20Restaurant%20OS/docs/architecture/HARDWARE_TEST_CHECKLIST.md) during on-site restaurant rollouts.

### Physical Hardware Verification Status Table

| Device Category | Specification / Standard | Software Emulator & Unit Tests | Physical Hardware Status |
|---|---|---|---|
| **80mm Thermal Receipt Printer** | EPSON TM-T82 / TVS RP-3200 (ESC/POS) | **PASS** (`EscPosBuilder`, `escpos.spec.ts`) | `NOT TESTED ON PHYSICAL HARDWARE` |
| **58mm Thermal KOT Printer** | NGX / SEWOO / Everycom (ESC/POS) | **PASS** (32-column formatting verified) | `NOT TESTED ON PHYSICAL HARDWARE` |
| **Cash Drawer Solenoid** | 24V RJ11 Solenoid (`ESC p 0 25 250`) | **PASS** (`1b700019fa` byte sequence verified) | `NOT TESTED ON PHYSICAL HARDWARE` |
| **Indic Font Rasterizer** | 1-bit Monochrome Bitmap (`GS v 0`) | **PASS** (Bitmap slicing & pitch verified) | `NOT TESTED ON PHYSICAL HARDWARE` |
| **Barcode / QR Scanner** | USB HID Keyboard Wedge (<50ms delay) | **PASS** (DOM keyboard event synthetic stream) | `NOT TESTED ON PHYSICAL HARDWARE` |
| **Customer-Facing Display** | Secondary Monitor HDMI / Web Channel | **PASS** (BroadcastChannel & UPI URI verified) | `NOT TESTED ON PHYSICAL HARDWARE` |
| **Local LAN Fallback Relay** | Node.js TCP raw bridge (`:4001`) | **PASS** (`scripts/lan-relay.cjs` verified) | `NOT TESTED ON PHYSICAL HARDWARE` |

---

## 5. Monorepo Quality Gate Verification

All quality gates were executed across the Turborepo monorepo:

### 1. Monorepo Typecheck
```bash
pnpm typecheck
```
- **Result:** **16 successful, 16 total tasks passed (0 errors)** across `@autonex/api`, `@autonex/web`, `@autonex/shared`, `@autonex/database`, `@autonex/permissions`, `@autonex/types`, `@autonex/ui`, `@autonex/validation`, `@autonex/auth`.

### 2. Monorepo Unit & Integration Tests
```bash
pnpm test
```
- **Result:** **16 successful, 16 total tasks passed (100% PASS)**
  - `@autonex/api`: **30 test suites passed, 227 tests passed** (including `printers.service.spec.ts`, `offline-sync.service.spec.ts`, `chaos-offline-sync.spec.ts`).
  - `@autonex/shared`: **10 test suites passed, 70 tests passed** (including `escpos.spec.ts`, `offline-sync.spec.ts`).
  - `@autonex/database`: **3 tests passed**.
  - `@autonex/permissions`: **4 tests passed**.
  - `@autonex/validation`: **4 tests passed**.
  - `@autonex/auth`: **3 tests passed**.
  - `@autonex/ui`: **5 tests passed**.

### 3. Monorepo Linter
```bash
pnpm lint
```
- **Result:** **16 successful, 16 total tasks passed (0 errors)**.

### 4. Code Formatting
```bash
pnpm format:check
```
- **Result:** **All matched files use Prettier code style (100% compliant)**.

---

## 6. Phase 3 Deliverables Checklist

- [x] **PWA Manifest & Service Worker**: Standalone offline shell, dynamic stale-while-revalidate cache, and offline fallback screen.
- [x] **IndexedDB Local Storage**: Zero-dependency native IndexedDB storage for menus, tables, settings, outbox queue, and KOTs.
- [x] **Sync Manager & Replay Engine**: Ordered replay, exponential backoff, network status listeners, and live UI sync badge.
- [x] **Idempotency & Conflict Engine**: Client-generated UUID mutation IDs, idempotency key validation, and server-side race condition protection.
- [x] **ESC/POS Thermal Engine**: 58mm & 80mm binary receipt and KOT builder, Hindi/Gujarati monochrome raster fallback, and Z-report generator.
- [x] **Cash Drawer Kick**: RJ11 solenoid kick pulse command generator and audited API endpoint.
- [x] **Hardware Web Drivers**: WebUSB, WebBluetooth, Raw TCP Port 9100 bridge, Barcode HID wedge, and Customer Display controller.
- [x] **Printers UI Screen**: Printer device registry, test print diagnostic, drawer kick trigger, and barcode scanner test input at `/dashboard/settings/printers`.
- [x] **Customer-Facing Display**: Dedicated dual-screen view at `/cfd` with real-time order broadcast and dynamic UPI QR code.
- [x] **Local LAN Fallback Relay**: Standalone Node.js relay server (`scripts/lan-relay.cjs`) and architectural documentation.
- [x] **Resilience Chaos Tests**: Mid-order drops, double-tap bursts, mid-payment drops, and table transfer races verified with automated tests.
- [x] **Hardware Test Checklist**: Detailed on-site technician instructions with explicit `NOT TESTED ON PHYSICAL HARDWARE` badges.

---

## 7. Next Phase Recommendation

With Phase 3 complete and verified, the next phase in the product roadmap is:
**Phase 4: Kitchen Display System (KDS 2.0) & Expediter Station**

*(Per strict protocol: STOPPING HERE. Awaiting user approval before starting Phase 4).*

