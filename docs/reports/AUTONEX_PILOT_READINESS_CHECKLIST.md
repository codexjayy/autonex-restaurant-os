# AutoNex Restaurant OS — Pilot Readiness Checklist
**Target:** 5–10 Pilot Restaurants in Small Indian Cities (Tier-2 / Tier-3)  
**Product Mission:** *Making Small Cities Digital*  
**Tagline:** *Smart Restaurant Management. Made Simple.*

This checklist provides an actionable, day-by-day operational guide for restaurant owners, managers, cashiers, and onboarding specialists rolling out AutoNex in a pilot restaurant.

---

## 1. Hardware & Infrastructure Verification

- [ ] **Billing Counter PC / POS Terminal:**
  - [ ] Windows 10/11 or Ubuntu Desktop running Chrome or Edge browser.
  - [ ] Minimum 4 GB RAM, display resolution 1366x768 or higher.
- [ ] **Receipt Thermal Printer:**
  - [ ] 58mm (2-inch) or 80mm (3-inch) ESC/POS thermal printer (USB, Bluetooth, or Ethernet).
  - [ ] Test print verified via AutoNex Billing screen (`"Test Thermal Print"` button).
  - [ ] Browser print settings configured: Margins set to *None*, Headers/Footers *Unchecked*.
- [ ] **Kitchen Display or KOT Printer:**
  - [ ] Android tablet (10-inch recommended) or kitchen monitor running Kitchen KDS (`/dashboard/kds`).
  - [ ] Audio alert chime enabled in browser settings for incoming orders.
  - [ ] Optional: Dedicated 80mm thermal KOT printer at kitchen pass counter.
- [ ] **Staff Mobile Devices:**
  - [ ] Standard Android smartphones for waiters with Chrome browser.
  - [ ] Bookmarked link to Waiter Station (`/dashboard/waiter`) and Quick Order (`/dashboard/staff-order`).
- [ ] **Internet & Local Network:**
  - [ ] Dual-band Wi-Fi router (2.4 GHz + 5 GHz) covering dining hall, counter, and kitchen.
  - [ ] Mobile hotspot fallback ready for power/broadband outages.

---

## 2. Restaurant Outlet Onboarding & Legal Setup

- [ ] **Restaurant Identity:**
  - [ ] Legal Business Name & Outlet Display Name entered accurately.
  - [ ] Complete postal address and phone number for receipt headers.
  - [ ] Pure Vegetarian badge (`isPureVeg: true`) enabled if applicable.
- [ ] **Tax & Regulatory Details:**
  - [ ] 15-digit GSTIN entered (if registered) or Tax Mode set to `NONE` (Composite Scheme).
  - [ ] 14-digit FSSAI License Number entered for print receipt footer.
  - [ ] GST Rate verified: standard 5% restaurant GST (2.5% CGST + 2.5% SGST).
  - [ ] Bill Round-Off enabled to round net bill to the nearest ₹1.
- [ ] **Digital Payments:**
  - [ ] Restaurant UPI VPA / QR code generated or static merchant QR display card at counter.
  - [ ] Manual UPI reference recording confirmed working for cashiers.

---

## 3. Physical Table Setup & QR Deployment

- [ ] **Table Registry:**
  - [ ] Dining floor tables created with natural table numbers (`T-01`, `T-02`, etc.).
  - [ ] Seating capacities assigned (2-seater, 4-seater, 6-seater, family booths).
  - [ ] Optional floor sections configured (*AC Hall*, *Garden*, *Rooftop*).
- [ ] **QR Code Stands & Table Tents:**
  - [ ] Bulk QR PDF generated via Tables & QR (`/dashboard/tables`).
  - [ ] QR code acrylic stands printed, laminated, and placed on tables.
  - [ ] Scanned each table QR with an Android and iPhone camera to verify instant menu loading without app install.

---

## 4. Menu Digitization & Pricing Audit

- [ ] **Categories & Hierarchy:**
  - [ ] Logical menu categories established (*Starters*, *Main Course*, *Breads & Rice*, *Beverages*, *Desserts*).
  - [ ] Category display sort order aligned with diner ordering habits.
- [ ] **Item Details & Dietary Badges:**
  - [ ] Every item has an accurate dietary tag (`VEG` [Green], `NON_VEG` [Red], `EGG` [Yellow]).
  - [ ] Base price entered accurately in integer paise (e.g. ₹280.00 entered as `280`).
  - [ ] Optional Hindi and regional language dish names configured for local diners.
  - [ ] Kitchen station assigned (*Tandoor*, *Chinese/Wok*, *Curry*, *Pantry/Bar*).
- [ ] **Daily Availability:**
  - [ ] Staff trained to use the instant "In Stock / 86" toggle when ingredients run out.

---

## 5. Staff Accounts & Role-Based Permissions

- [ ] **Owner Account:**
  - [ ] Full administrative access, analytics, tax configuration, and role management.
- [ ] **Cashier Account:**
  - [ ] Access to Billing & Payments, Cash Drawer, Dining Floor, and Customer CRM.
- [ ] **Waiter Accounts:**
  - [ ] Restricted access: Waiter Station, Dining Floor, Quick Order, and Kitchen KDS.
  - [ ] Hidden: Billing adjustments, analytics, recipe costs, and tenant settings.
- [ ] **Kitchen Staff Account:**
  - [ ] Restricted strictly to Kitchen KDS (`/dashboard/kds`) ticket board.

---

## 6. Daily Shift Operations Checklist

### Morning Opening (Before Lunch Rush)
1. **Login & Float Opening:**
   - Cashier signs in and navigates to *Orders & Billing > Cash Drawer*.
   - Count physical cash in cash drawer box.
   - Enter opening float (e.g. ₹2,000.00) and click `"Open Drawer"`.
2. **Floor Readiness:**
   - Verify table QR stands are clean and placed on designated tables.
   - Waiters sign in on mobile devices and check assigned tables.
3. **Kitchen Setup:**
   - Kitchen tablet powered on and logged in to `/dashboard/kds`.
   - Audio chime tested by sending a test order or tapping volume.
4. **Printer Test:**
   - Billing counter staff clicks `"Test Thermal Print"` in Billing screen.
   - Confirm receipt prints clearly on 58mm or 80mm paper roll.

### During Active Service
1. **Dine-in Service Flow:**
   - Waiter opens table session or customer scans table QR code.
   - Customer submits order -> KOT ticket appears instantly on Kitchen KDS.
   - Kitchen transitions status: *Received* -> *Preparing* -> *Ready for Pickup*.
   - Waiter receives audio/visual alert on handheld phone and serves food.
2. **Add-on Rounds:**
   - Additional drinks, rotis, or desserts submitted through the same table QR code appear as *Round 2 / Add-On* on KDS with separate round numbers.
3. **Bill Settlement:**
   - Customer requests bill via QR code or calls waiter.
   - Cashier opens bill in *Billing & Payments*.
   - Enter customer mobile number to award loyalty points.
   - Accept payment via Cash, UPI, or Split (e.g. ₹500 Cash + ₹350 UPI).
   - Print thermal receipt (58mm/80mm) and hand to customer.
   - Table automatically marks as available for the next guests.

### Night Closing (Shift End)
1. **Verify Open Tables:**
   - Ensure all dining sessions are settled and closed on *Dining Floor*.
2. **Drawer Blind Count & Shift Reconciliation:**
   - Cashier counts actual physical currency in drawer.
   - Enter counted cash in *Cash Drawer > Close Drawer*.
   - System calculates variance against recorded cash transactions.
   - Click `"Close & Generate Z-Report"`.
   - Print or save daily Z-Report PDF.
3. **Daily Data Backup:**
   - Ensure scheduled backup script (`scripts/backup-db.ps1`) executed successfully, or run manually.
4. **Owner Review:**
   - Owner checks *Reports > Analytics* for daily gross sales, cash vs UPI split, and average order value.

---

## 7. Pilot Support & Escalation Protocol

- **Level 1 (On-Site Staff):** Simple Wi-Fi reconnection, paper roll replacement, browser refresh.
- **Level 2 (AutoNex Onboarding Lead):** Menu item adjustments, user role reset, printer configuration.
- **Level 3 (Engineering Lead):** Database restoration, hotfixes, critical API errors.
- **Priority Emergency Line:** Shared directly with restaurant owners during the pilot period.

