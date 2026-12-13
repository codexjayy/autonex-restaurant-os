# ORDINO — Sidebar Logo Visual Correction Report

- **Date:** 2026-12-13
- **File Modified:** `apps/web/src/components/dashboard-shell.tsx` (lines 688–743 only; zero navigation, permission, or business logic changes)
- **Status:** **COMPLETE & VISUALLY VERIFIED**

---

## 1. Asset Inspection Results

Before adjusting CSS sizing, all three relevant official `.webp` assets were measured directly from `apps/web/public/branding/`:

| Asset                            | Native Dimensions | Aspect Ratio | Interior Surface      | Internal Padding / Edge Findings                                                                        |
| -------------------------------- | ----------------: | -----------: | --------------------- | ------------------------------------------------------------------------------------------------------- |
| `ordino-sidebar-dark.webp`       |       `574 × 255` |  `2.251 : 1` | `#121923` (deep navy) | Suitable for expanded dark sidebar; had a 2px light anti-aliased perimeter edge from the source JPEG.   |
| `ordino-icon-only.webp`          |       `275 × 165` |  `1.667 : 1` | `#fefefe` (white)     | `152 × 152` icon centered with ~22% horizontal margin; suitable for collapsed sidebar & mobile top bar. |
| `ordino-primary-horizontal.webp` |      `1024 × 282` |  `3.631 : 1` | `#fdfdfd` (white)     | Light-background primary wordmark; retained for Login/Register/Landing light surfaces.                  |

---

## 2. Root Cause & Visual Fix Applied

**Root Cause:**

1. Previously, `ordino-sidebar-dark.webp` was constrained to `h-10` (`40px`), rendering at only **`90 × 40px`** inside the `256px` sidebar — leaving the ORDINO wordmark undersized and weak.
2. The outer 2px light perimeter of the source JPEG created a faint rectangular box against the `#0E1525` sidebar background.

**Changes in `apps/web/src/components/dashboard-shell.tsx`:**

1. Dedicated expanded branding header (`min-h-[76px]`, `bg-[#121923]` matching `ordino-sidebar-dark.webp`'s exact interior navy hex, `px-3.5 py-2`, `gap-2`, `border-b border-white/[0.08]`) giving a `~228 × 76px` branding zone.
2. Increased `ordino-sidebar-dark.webp` to `h-[72px] w-auto max-w-[196px] object-contain [clip-path:inset(2px)]`:
   - Renders at **`162 × 72px`** (**3.24× larger area**, exact `2.251:1` aspect ratio preserved, zero stretching or logo cropping).
   - `[clip-path:inset(2px)]` hides only the 2px outer JPEG hairline artifact while keeping 100% of the logo and wordmark untouched, seamlessly blending into `#121923` with **zero visible border or box**.
3. Updated collapsed sidebar (`w-[72px]`) to center `ordino-icon-only.webp` cleanly at `h-9 w-auto max-w-[52px] rounded-md object-contain` (`52 × 36px`).
4. Refined collapse toggle (`h-7 w-7`) so it sits cleanly alongside the expanded logo without crowding.

---

## 3. Before vs. After Measurements & Responsive Verification

| Viewport / State                          | Asset Used                 | Before (`W × H`) |  After (`W × H`) | Visual Check                                         |
| ----------------------------------------- | -------------------------- | ---------------: | ---------------: | ---------------------------------------------------- |
| **Desktop `1440×900` (Expanded)**         | `ordino-sidebar-dark.webp` |      `90 × 40px` | **`162 × 72px`** | Seamless navy blend, zero box/border, crisp wordmark |
| **Laptop `1280×720` (Expanded)**          | `ordino-sidebar-dark.webp` |      `90 × 40px` | **`162 × 72px`** | Identical crisp framing, zero clipping               |
| **Desktop `1440×900` (Collapsed `72px`)** | `ordino-icon-only.webp`    |      `44 × 32px` |  **`52 × 36px`** | Centered cleanly above expand toggle                 |
| **Mobile `390×844` (Drawer Open)**        | `ordino-sidebar-dark.webp` |      `90 × 40px` | **`162 × 72px`** | Seamless header beside close (`X`) button            |
| **Mobile `390×844` (Top Bar)**            | `ordino-icon-only.webp`    |      `47 × 28px` |  **`47 × 28px`** | Clean compact mark, zero duplicate logo on desktop   |

### Verification Artifacts (Captured via Headless Chrome)

- Before (Desktop Expanded): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\sidebar_shots\before_desktop_expanded.png`
- After (Desktop Expanded): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\sidebar_shots\after_desktop_expanded.png`
- After (Desktop Collapsed): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\sidebar_shots\after_desktop_collapsed.png`
- After (Mobile Drawer): `C:\Users\ASUS\.gemini\antigravity\brain\5f7aaead-975d-49ab-9e0b-14cb86dedf0b\scratch\sidebar_shots\after_mobile_drawer.png`

### Build / Static Checks

- `pnpm --filter @autonex/web typecheck` (`tsc --noEmit`): **PASS (`0` errors)**
- `pnpm --filter @autonex/web lint`: **PASS (`0` errors)**
