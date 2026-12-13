# ORDINO — Official Brand Assets Integration Report

- **Date:** 2026-12-13
- **Application:** Ordino Restaurant OS (`apps/web`)
- **Status:** **COMPLETE — VERIFIED**
- **Strict Constraints Respected:** Zero redrawing, recoloring, cropping, or distortion of any official asset; zero business logic, authentication, permission, or payment changes; no deployment, Git commit, or push.

---

## 1. Official Asset Mapping (All 9 Assets Installed)

All 9 supplied official brand assets were visually identified, converted losslessly to WebP (`sharp(...).webp({ lossless: true })`, preserving exact pixel dimensions and colors), and installed in `apps/web/public/branding/`. All 9 obsolete `.png` duplicates in `apps/web/public/branding/` were removed after updating every reference.

**Critical Fix Discovered During Audit:** Four previously stored PNG files in `apps/web/public/branding/` were swapped (`ordino-dark-background` ↔ `ordino-sidebar-dark`, and `ordino-light-background` ↔ `ordino-sidebar-light`). All 9 canonical `.webp` files now match their exact visual identity and dimensions:

| Canonical File (`apps/web/public/branding/`) | Source Uploaded Asset              |   Dimensions | Visual Role                                                                     |
| -------------------------------------------- | ---------------------------------- | -----------: | ------------------------------------------------------------------------------- |
| `ordino-app-icon-dark.webp`                  | `media_1797176340503_c585d63f.png` |  `235 × 235` | App icon on dark navy rounded square (PWA maskable)                             |
| `ordino-app-icon-light.webp`                 | `media_1797176340508_2c861dc6.png` |  `235 × 235` | App icon on light rounded square (PWA & Apple touch icon)                       |
| `ordino-favicon.webp`                        | `media_1797176340814_0b7ca25a.png` |  `256 × 256` | Browser tab favicon & PWA shortcut icon                                         |
| `ordino-icon-only.webp`                      | `media_1797176340764_49d904db.png` |  `275 × 165` | Standalone symbol (collapsed sidebar, mobile top bar, loading & offline states) |
| `ordino-primary-horizontal.webp`             | `media_1797176340954_78a14b17.jpg` | `1024 × 282` | Primary horizontal wordmark (Login, Register, Landing, Invite, Legal headers)   |
| `ordino-dark-background.webp`                | `media_1797176340777_08a4fa0e.jpg` |  `422 × 269` | Full stacked logo on dark navy (Super Admin Login, Dark-mode Onboarding)        |
| `ordino-light-background.webp`               | `media_1797176340826_d0e83dca.png` |  `325 × 260` | Full stacked logo on light surface (Onboarding Setup Wizard)                    |
| `ordino-sidebar-dark.webp`                   | `media_1797176340870_befe89b1.jpg` |  `574 × 255` | Horizontal dark-navy sidebar & dark-theme header logo                           |
| `ordino-sidebar-light.webp`                  | `media_1797176340885_01e0e6a5.jpg` |  `643 × 255` | Horizontal light-surface sidebar logo                                           |

_(Legacy `/favicon.ico` and `/favicon.png` in `apps/web/public/` remain intact as fallback for legacy user agents.)_

**Missing Assets:** **None (9/9 supplied and integrated).**

---

## 2. Files Changed

### Brand Assets & PWA Configuration (`apps/web/public`)

- `apps/web/public/branding/ordino-*.webp` (9 files created; 9 obsolete `.png` files removed)
- `apps/web/public/manifest.json` — Updated `icons` and `shortcuts` to `image/webp` (`ordino-favicon.webp`, `ordino-app-icon-light.webp`, `ordino-app-icon-dark.webp`).
- `apps/web/public/manifest.webmanifest` — Updated `icons` and `shortcuts` to `.webp` and aligned `start_url` to `/dashboard` (fixing stale `/dashboard/pos`).
- `apps/web/public/sw.js` — Bumped `CACHE_VERSION` to `'ordino-v2.2-pwa'` and updated precached icon URLs to `.webp` (including `ordino-icon-only.webp`).
- `apps/web/public/offline.html` — Added `ordino-icon-only.webp` branding above the offline notice.

### Application Components & Routes (`apps/web/src`)

- `apps/web/src/components/brand-logo.tsx` — Updated `ASSET_MAP` to all 9 `.webp` paths with corrected native width/height dimensions.
- `apps/web/src/app/layout.tsx` — Updated Next.js `metadata.icons` (`icon`, `shortcut`, `apple`) to `/branding/ordino-favicon.webp` and `/branding/ordino-app-icon-light.webp` (retaining `/favicon.ico` fallback).
- `apps/web/src/components/dashboard-shell.tsx` — Updated expanded dark sidebar to `variant="sidebar-dark"` and collapsed sidebar to `variant="icon-only"`; preserved `variant="icon-only"` on mobile top bar (`lg:hidden`) with zero duplicate logos.
- `apps/web/src/app/dashboard/onboarding/page.tsx` — Added official full stacked logo (`light-background` / `dark-background`) in the onboarding header card and `icon-only` in the loading state.
- `apps/web/src/app/login/page.tsx` & `apps/web/src/app/register/page.tsx` — Kept `primary-horizontal` on light background and updated dark mode variant to `sidebar-dark`.
- `apps/web/src/app/super-admin/page.tsx` — Updated dark executive header bar logo to `sidebar-dark` (horizontal dark variant).
- `apps/web/src/app/page.tsx`, `apps/web/src/app/invite/page.tsx`, `apps/web/src/app/privacy/page.tsx`, `apps/web/src/app/terms/page.tsx` — Kept `primary-horizontal` on light theme and updated dark theme variant to `sidebar-dark`.

---

## 3. Verification Results

| Check                                | Result   | Details                                                                                                                   |
| ------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Obsolete `.png` Reference Scan**   | **PASS** | `0` remaining `/branding/*.png` references across `apps/web/src` and `apps/web/public`                                    |
| **Web Typecheck (`tsc --noEmit`)**   | **PASS** | `0` errors                                                                                                                |
| **Web ESLint**                       | **PASS** | `0` errors                                                                                                                |
| **HTTP Asset & Manifest Endpoints**  | **PASS** | All `12/12` endpoints (`9` `.webp` assets, `/manifest.json`, `/manifest.webmanifest`, `/favicon.ico`) returned HTTP `200` |
| **Browser Favicon**                  | **PASS** | `<link rel="icon" href="/branding/ordino-favicon.webp">` verified in live DOM                                             |
| **`/login`**                         | **PASS** | `ordino-primary-horizontal.webp` (`1024×282` -> `174×48`, `broken=0`)                                                     |
| **`/register`**                      | **PASS** | `ordino-primary-horizontal.webp` (`1024×282` -> `174×48`, `broken=0`)                                                     |
| **`/super-admin/login`**             | **PASS** | `ordino-dark-background.webp` (`422×269` -> `88×56`, `broken=0`)                                                          |
| **`/dashboard` (Expanded Sidebar)**  | **PASS** | `ordino-sidebar-dark.webp` (`574×255` -> `90×40`, zero duplicate logos, `broken=0`)                                       |
| **`/dashboard` (Collapsed Sidebar)** | **PASS** | `ordino-icon-only.webp` (`275×165` -> `44×32`, `broken=0`)                                                                |
| **`/dashboard/onboarding`**          | **PASS** | `ordino-light-background.webp` (`325×260` -> `80×64`), `ordino-sidebar-dark.webp` in sidebar, `broken=0`                  |
| **`/dashboard` (Mobile `390×844`)**  | **PASS** | `ordino-icon-only.webp` (`275×165` -> `47×28` in mobile bar, desktop sidebar hidden, `broken=0`)                          |
| **Browser Console Errors**           | **PASS** | **`0` console errors** across all verified routes                                                                         |
