# ORDINO — Guest QR Ordering Page (`/t/[token]`) Responsive UI Fix Report

**Date:** 2026-12-12  
**Route:** `/t/[token]`  
**Scope:** Responsive desktop, tablet, and mobile layout redesign for the guest QR ordering experience without modifying QR token validation, tenant/outlet security, billing calculations, checkout lock rules, order submission/idempotency, or backend API contracts.

---

## 1. Summary of Root Causes Fixed

1. **Narrow Fixed Container (`max-w-2xl` / 672px):** The sticky header, session status banner, flash banner, menu catalog, loading skeleton, and persistent bottom cart bar were all restricted to `max-w-2xl`, leaving excessive whitespace on desktop (`1280px–1440px`) and tablet (`1024px`).
2. **Single-Column Menu List:** Menu items rendered in a vertical `space-y-3` stack at all widths instead of using a 2-column grid on desktop/tablet.
3. **Visible Horizontal Category Scrollbar:** The category bar used `overflow-x-auto` at all breakpoints with a native OS scrollbar visible even when plenty of desktop space was available.
4. **Checkout Locked Banner & Disabled Feedback:** The `Checkout Locked (Bill Requested)` strip used an understated text link (`View Bill`) and generic disabled `Add` buttons without lock feedback.

---

## 2. Exact Files Modified

| File                                                                                                                | Changes Made                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| :------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [apps/web/src/app/globals.css](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/globals.css#L148-L157)         | Added `.no-scrollbar` utility class (`scrollbar-width: none`, `-ms-overflow-style: none`, `::-webkit-scrollbar { display: none; }`) for clean horizontal mobile category scrolling.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| [apps/web/src/app/t/[token]/page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/t/%5Btoken%5D/page.tsx) | • Expanded responsive centered container from `max-w-2xl` (672px) to `max-w-6xl` (1152px) across header, status banners, flash banner, menu catalog, loading skeleton, and bottom cart bar.<br>• Redesigned compact restaurant header with navy-badged Ordino logo, branch name, `MapPin` address line, deep-navy table badge, `Orders (N)` pill, and desktop/tablet header cart summary pill.<br>• Upgraded the `Checkout Locked (Bill Requested) • Ordering paused for billing` banner with an amber lock icon badge and deep-navy `View Bill` button with `Receipt` icon, preserving all backend checkout lock rules.<br>• Aligned search input (with clear button) and dietary filter buttons (`All`, `Veg`, `Non-Veg`, `Egg`) into a clean responsive toolbar.<br>• Replaced the scrolling desktop category strip with wrapping chips on `md+` (`md:flex-wrap md:overflow-visible`) and smooth hidden-scrollbar horizontal scrolling on mobile (`no-scrollbar flex-nowrap overflow-x-auto`).<br>• Upgraded menu catalog to a responsive 2-column desktop/tablet grid (`grid-cols-1 md:grid-cols-2`), added category item counts, empty search/filter reset state, `line-clamp-2` truncation for long titles/descriptions, consistent `min-w-[96px]` CTA buttons, lock icon on checkout-locked `Add`/`Customize` buttons, and `N in cart` item badges. |

---

## 3. Browser & Responsive Verification Evidence

Verified live against `http://localhost:3000` + `http://localhost:4000/api/v1` using Playwright Chromium (`verify_guest_qr_layout.cjs`) on real `Decent — Main Branch` tables:

- **Checkout-Locked Table:** `Table T-QCK-4752` (`status: BILL_REQUESTED`)
- **Open Ordering Table:** `Table T-PH5-3832` (interactive filter + cart verification)

### 3.1 Four-Viewport Layout & Overflow Matrix

| Viewport                 | Container Width | Page Overflow |            Category Nav Overflow             | Menu Grid Columns | Clipped Cards | Broken Images |            Checkout Locked Banner             | Console / Hydration Errors |
| :----------------------- | :-------------: | :-----------: | :------------------------------------------: | :---------------: | :-----------: | :-----------: | :-------------------------------------------: | :------------------------: |
| **1440 × 900** (Desktop) |    `1152px`     |     `0px`     |        `0px` (wrapped, no scrollbar)         |        `2`        |      `0`      |      `0`      | Verified (`View Bill` + locked `Add` buttons) |         `0` / `0`          |
| **1280 × 800** (Laptop)  |    `1152px`     |     `0px`     |        `0px` (wrapped, no scrollbar)         |        `2`        |      `0`      |      `0`      | Verified (`View Bill` + locked `Add` buttons) |         `0` / `0`          |
| **1024 × 768** (Tablet)  |    `1024px`     |     `0px`     |        `0px` (wrapped, no scrollbar)         |        `2`        |      `0`      |      `0`      | Verified (`View Bill` + locked `Add` buttons) |         `0` / `0`          |
| **390 × 844** (Mobile)   |     `390px`     |     `0px`     | Hidden-scrollbar swipe rail (`no-scrollbar`) |        `1`        |      `0`      |      `0`      | Verified (`View Bill` + locked `Add` buttons) |         `0` / `0`          |

### 3.2 Interactive Ordering & Filter Verification (`Table T-PH5-3832`)

- **Dietary Filter (`Veg`):** Filtered cleanly (`42` veg items matched).
- **Search Filter (`"Paneer"`):** Filtered live to `6` matching items; clearing restored full catalog.
- **Add to Cart & Cart Visibility:** Clicked `+ Add` on `Hot & Sour Soup`; verified `1 in cart` badge on card, desktop header cart summary pill (`1 • ₹160.00`), and persistent bottom cart bar (`1 item • ₹160.00 | View Cart →`) all visible and aligned at `1152px`.

### 3.3 Visual Proof Screenshots

Captured and visually inspected for all four viewports plus active cart state:

- Desktop `1440×900` (Checkout Locked): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\qr_fix_1440x900.png`
- Laptop `1280×800` (Checkout Locked): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\qr_fix_1280x800.png`
- Tablet `1024×768` (Checkout Locked): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\qr_fix_1024x768.png`
- Mobile `390×844` (Checkout Locked): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\qr_fix_390x844.png`
- Desktop `1440×900` (Open Table + Active Cart): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\screenshots\qr_fix_open_cart_1440x900.png`

---

## 4. Static & Safety Verification

| Check                         | Command                                                                                                                                      | Result                                                                                                         |
| :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| **Web Typecheck**             | `pnpm --filter @autonex/web typecheck`                                                                                                       | **PASSED** (`0` errors)                                                                                        |
| **Web ESLint**                | `pnpm --filter @autonex/web lint`                                                                                                            | **PASSED** (`0` errors; 12 pre-existing `no-explicit-any` warnings in unrelated `offline`/`sw-provider` files) |
| **Backend / Security Safety** | No changes to API controllers, QR token validation, tenant/outlet guards, billing math, checkout lock rules, idempotency, or KDS integration | **PRESERVED**                                                                                                  |
