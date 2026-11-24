# ORDINO — Hardware Verification & Field Testing Checklist

**Product:** ORDINO — Powered by AutoNex Technologies  
**Phase:** Phase 3: Offline-First & Hardware Layer  
**Target Environment:** Indian Restaurant Field Installations (Windows POS, Android Tablets, Thermal Printers)

---

> [!IMPORTANT]
> In accordance with project engineering rules, all software drivers, binary ESC/POS generators, and protocol parsers have been tested and verified via synthetic unit and integration suites. Items requiring physical on-premise hardware peripherals are explicitly marked as **[NOT TESTED ON PHYSICAL HARDWARE]** and provide a manual field test script for deployment engineers.

---

## 1. Hardware Inventory & Test Matrix

| Category                   | Device Model / Protocol               | Implementation Status   | Physical Test Status                       | Verification Script / Test Suite                |
| :------------------------- | :------------------------------------ | :---------------------- | :----------------------------------------- | :---------------------------------------------- |
| **Receipt Printer (80mm)** | Epson TM-T82 / TVS RP-3200 (USB)      | Driver Implemented      | ⚠️ **NOT TESTED ON PHYSICAL HARDWARE**     | `packages/shared/src/escpos.spec.ts`            |
| **Receipt Printer (80mm)** | Network TCP port 9100                 | Driver Implemented      | ⚠️ **NOT TESTED ON PHYSICAL HARDWARE**     | `apps/api/test/printers.service.spec.ts`        |
| **KOT Printer (58mm)**     | Bluetooth Handheld / Belt Printer     | Driver Implemented      | ⚠️ **NOT TESTED ON PHYSICAL HARDWARE**     | `packages/shared/src/escpos.spec.ts`            |
| **Cash Drawer Solenoid**   | RJ11 24V Kick Pulse (ESC p 0 25 250)  | Protocol Implemented    | ⚠️ **NOT TESTED ON PHYSICAL HARDWARE**     | `apps/api/test/printers.service.spec.ts`        |
| **Barcode / QR Scanner**   | USB / Bluetooth HID Keyboard Wedge    | Listener Implemented    | ⚠️ **NOT TESTED ON PHYSICAL HARDWARE**     | `apps/web/e2e/phase-3-offline-hardware.spec.ts` |
| **Customer Display (CFD)** | Secondary Monitor / Tablet (HTML/CFD) | Controller Implemented  | ✅ **VERIFIED (Browser Multi-Window)**     | `/cfd` route & `customerDisplay`                |
| **Audio Alerts**           | KDS & Scanner Synth (Web Audio API)   | Synthesizer Implemented | ✅ **VERIFIED (Headless AudioContext)**    | `useKdsAudio` & `use-kds-audio.ts`              |
| **Offline Cache**          | Browser IndexedDB + Service Worker    | Engine Implemented      | ✅ **VERIFIED (Playwright & Chaos Specs)** | `apps/api/test/chaos-offline-sync.spec.ts`      |

---

## 2. On-Site Field Testing Scripts (For Deployment Engineers)

### 2.1 Thermal Receipt Printer (80mm / 58mm)

1. Power on the thermal printer and ensure paper roll is loaded with thermal side facing head.
2. Connect printer via USB cable or assign static IP on restaurant router (e.g., `192.168.1.200`).
3. Navigate to **ORDINO Dashboard > Settings > Printers & Hardware**.
4. Click **Add Printer**, enter:
   - Name: `Counter Main 80mm`
   - Connection Type: `USB` (or `NETWORK` with IP `192.168.1.200` port `9100`)
   - Station: `BILLING`
   - Width: `80mm`
   - Set as Default Receipt Printer: `Checked`
5. Click **Test Print**.
6. **Expected Outcome:**
   - Printer feeds paper and outputs bold header `ORDINO HARDWARE TEST`.
   - QR code is sharply rasterized and readable by a phone camera.
   - Paper blade performs partial cut leaving slip accessible.

### 2.2 Cash Drawer Kick Pulse (RJ11 Solenoid)

1. Plug the RJ11 modular cable from the cash drawer into the back of the thermal printer (DK port).
2. On the Printers & Hardware settings page, click **Test Cash Drawer Kick**.
3. **Expected Outcome:**
   - Solenoid clicks with 50ms pulse and drawer spring slides drawer open.
   - Audit log row `CASH_DRAWER_KICK_MANUAL` is registered on the server.

### 2.3 Handheld Barcode Scanner (HID Keyboard Wedge)

1. Plug USB wireless dongle or pair Bluetooth handheld scanner.
2. Open the **Printers & Hardware** settings screen or **POS Terminal**.
3. Scan any sample item or order barcode (Code128 / QR).
4. **Expected Outcome:**
   - Diagnostic pad displays scanned string within $< 50$ms without character dropping.
   - Successful scan sound chime plays.

### 2.4 Offline Mid-Meal WAN Disconnection Drill

1. Open POS terminal on laptop or tablet (`/dashboard/pos`).
2. Unplug router WAN cable (internet offline, Wi-Fi still broadcasting).
3. The sync badge transitions from green **Online** to amber **Offline (0 pending)**.
4. Punch an order with 2 items and tap **Send KOT (F4)**.
5. The order is stored locally in IndexedDB `outbox` and sync badge updates to **Offline (1 pending)**.
6. Reconnect WAN cable.
7. Within 15 seconds, the sync engine fires, drains the outbox, and sync badge turns green **Online**.
8. Verify on KDS tablet that ticket appears with original timestamp and zero duplicates.
