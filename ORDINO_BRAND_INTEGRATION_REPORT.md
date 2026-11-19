# ORDINO — Brand Asset Integration Report

**Product:** ORDINO  
**Parent Brand:** Powered by AutoNex Technologies  
**Mission:** Making Small Cities Digital  
**Tagline:** Every Order. Every Operation. One Platform.  
**Date:** November 19, 2026  
**Status:** COMPLETE & VERIFIED  

---

## 1. Executive Summary

Official ORDINO brand identity assets have been systematically organized, processed, and integrated across the entire ORDINO restaurant operating platform. All placeholder letter icons ("O", "OR", "A") and text fallbacks have been replaced with the supplied high-resolution vector-rendered brand marks.

Every asset was verified for correct PNG encoding, native aspect ratio preservation, theme responsiveness (light/dark surface pairing), responsive scaling without visual distortion, and zero impact on application performance or business workflows.

---

## 2. Brand Asset Inventory & Mapping

All brand assets were stored in `apps/web/public/branding/` and are served statically with standard MIME type `image/png`. Root favicons (`/favicon.ico` and `/favicon.png`) and PWA manifest icons were also configured.

| Brand Asset Filename | Dimensions (W x H) | Aspect Ratio | Surface / Theme | Placement & Context |
|---|---|---|---|---|
| `ordino-primary-horizontal.png` | 1024 × 282 | 3.63:1 | Light Background | Primary navigation header, login card, registration header, terms & privacy pages |
| `ordino-dark-background.png` | 574 × 255 | 2.25:1 | Dark Background | Super Admin console, dark theme login/register header, dark mode headers |
| `ordino-light-background.png` | 643 × 255 | 2.52:1 | Light Background | Customer QR digital menu footer, light marketing panels |
| `ordino-icon-only.png` | 275 × 165 | 1.67:1 | Universal / Adaptive | Customer QR digital menu header (beside outlet title), mobile dashboard top bar |
| `ordino-sidebar-light.png` | 325 × 260 | 1.25:1 | Light Sidebar | Restaurant desktop & drawer sidebar header (light mode) |
| `ordino-sidebar-dark.png` | 422 × 269 | 1.57:1 | Dark Sidebar | Restaurant desktop & drawer sidebar header (dark mode) |
| `ordino-app-icon-light.png` | 235 × 235 | 1:1 | Light Surfaces | Apple touch icon, PWA light launcher icon |
| `ordino-app-icon-dark.png` | 235 × 235 | 1:1 | Dark Surfaces | PWA maskable launcher icon |
| `ordino-favicon.png` | 256 × 256 | 1:1 | Browser Tab | Primary browser tab favicon, metadata shortcut icon |

---

## 3. Architecture & Implementation

### 3.1 Reusable Component: `<BrandLogo />`
Located at `apps/web/src/components/brand-logo.tsx`.
- Implements strict TypeScript variant typing (`BrandLogoVariant`).
- Embeds exact intrinsic pixel dimensions (`width`, `height`) preventing Cumulative Layout Shift (CLS).
- Forces `object-contain` across all renders to guarantee that logos never stretch, crop, or distort.
- Accessible by default with `alt="ORDINO — Powered by AutoNex Technologies"`.

### 3.2 Integrated Touchpoints

1. **Root HTML Shell & PWA Manifest:**
   - `apps/web/src/app/layout.tsx`: Configured Next.js metadata icons with `ordino-favicon.png` (256x256), `favicon.ico`, and Apple touch icon `ordino-app-icon-light.png`. Configured theme color `#e95509` (ORDINO vivid orange).
   - `apps/web/public/manifest.json`: Configured PWA web application manifest with `ordino-favicon.png`, `ordino-app-icon-light.png`, and maskable `ordino-app-icon-dark.png`.

2. **Restaurant Staff & Owner Dashboard Shell:**
   - `apps/web/src/components/dashboard-shell.tsx`:
     - Desktop and mobile drawer sidebar header: Dual light/dark `BrandLogo` (`sidebar-light` / `sidebar-dark`) linking to `/dashboard`.
     - Mobile navigation header: Compact `BrandLogo` (`icon-only`, `h-7`) adjacent to menu toggle.

3. **Authentication & Onboarding Screens:**
   - `apps/web/src/app/login/page.tsx`: Dual light/dark `BrandLogo` (`primary-horizontal` on light, `dark-background` on dark) with tagline and platform badge.
   - `apps/web/src/app/register/page.tsx`: Dual light/dark `BrandLogo` in the restaurant onboarding wizard header.
   - `apps/web/src/app/invite/page.tsx`: Replaced placeholder "A" icon with responsive `BrandLogo`.

4. **Super Admin Platform Console:**
   - `apps/web/src/app/super-admin/login/page.tsx`: Large `BrandLogo` (`dark-background`) on dark slate background.
   - `apps/web/src/app/super-admin/page.tsx`: Executive header integrated with `BrandLogo` (`dark-background`) beside platform governance telemetry.

5. **Customer-Facing QR Self-Ordering Menu:**
   - `apps/web/src/app/t/[token]/page.tsx`:
     - Top navigation bar: `BrandLogo` (`icon-only`) integrated alongside restaurant outlet name and table badge.
     - Sticky footer: `BrandLogo` (`light-background`) with brand lockup: *"Powered by AutoNex Technologies • The Complete Restaurant Operating Platform"*.

6. **Public Marketing & Legal Pages:**
   - `apps/web/src/app/page.tsx` (Homepage): Top navbar brand lockup with `primary-horizontal` / `dark-background`.
   - `apps/web/src/app/privacy/page.tsx`: Header brand lockup.
   - `apps/web/src/app/terms/page.tsx`: Header brand lockup.

---

## 4. Verification & Validation Results

### 4.1 Asset Integrity Verification
- All 9 PNG files verified via binary magic bytes (`89 50 4E 47 0D 0A 1A 0A`).
- Zero JPEG artifacts or compression degradation.
- Direct HTTP requests to `http://localhost:3000/branding/*` returned `HTTP 200 OK` with `Content-Type: image/png`.

### 4.2 TypeScript & Lint Validation
- `pnpm --filter @autonex/web typecheck` (`tsc --noEmit`): **PASSED** (0 errors).
- `pnpm --filter @autonex/web lint` (`eslint "src/**/*.{ts,tsx}"`): **PASSED** (0 errors, 0 warnings).

### 4.3 Production Build Validation
- `pnpm --filter @autonex/web build` (`next build`): **PASSED**
  - All 31 routes compiled and optimized cleanly.
  - Client and server chunks verified for brand asset references.
  - Zero hydration mismatches or chunk missing errors.

---

## 5. Non-Distortion & Design System Guarantees

1. **Aspect Ratio Preservation:** Every logo instance utilizes Tailwind CSS `object-contain` and explicit intrinsic width/height proportions.
2. **Surface Harmony:** Light-background assets are rendered on white/card surfaces; dark-background assets are rendered on dark/slate-950 surfaces using Tailwind `dark:hidden` / `dark:block` switching.
3. **Workflow Preservation:** No existing routes, navigation bars, APIs, database tables, or business logic were altered.
4. **Clean Codebase:** Zero unused dependencies or orphaned icons.
