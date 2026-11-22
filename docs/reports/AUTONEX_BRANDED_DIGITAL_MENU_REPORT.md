# AutoNex Restaurant OS — Branded Digital Menu & Customer Experience Upgrade

**Mission:** Making Small Cities Digital  
**Product Tagline:** Smart Restaurant Management. Made Simple.  
**Date:** November 18, 2026  
**Status:** Complete & Fully Verified (100% Tests Passing)

---

## 1. Executive Summary

As part of AutoNex Restaurant OS's mission of **"Making Small Cities Digital"**, the QR Digital Menu has been transformed from a basic utility into an immersive, restaurant-branded mini-website. Customers dining at small and medium-sized restaurants across India can scan a table QR code and immediately access a beautiful, localized digital menu without downloading any app or creating an account.

The upgrade balances an appetite-stimulating customer presentation with airtight restaurant operational controls, bilingual printable table assets, and zero-trust backend security.

---

## 2. Key Capabilities Delivered

### 2.1 Restaurant Branding & Visual Identity
Restaurant owners can now personalize their digital menu to match their restaurant's identity:
- **Hero Banner & Logo Presentation:** Display high-resolution restaurant cover images, circular logo badges, and welcoming outlet descriptions.
- **Pure-Veg / Multi-Cuisine Badging:** Prominent green leaf badge with `"Pure Veg Restaurant"` (शुद्ध शाकाहारी / શુદ્ધ શાકાહારી) or `"Multi-Cuisine Restaurant"` badge.
- **Operating Hours & Contact Information:** Real-time visibility into outlet opening hours (`11:00 AM - 11:30 PM`), address, and quick-call phone links.
- **Brand Theme Colors & Social Media Integration:** Support for restaurant primary brand colors and direct links to Instagram, Facebook, and Google Reviews.

### 2.2 Appetite-Focused Food Presentation & Menu Browsing
- **Dish Cards:** Rich visual cards featuring dish images with graceful, branded SVG icon fallbacks (`UtensilsCrossed`) when photography is unavailable.
- **Sticky Category Pill Navigation:** Horizontal pill scroller pinned to the top on mobile, featuring live item counts for every category (`All (24)`, `Starters (5)`, `Main Course (12)`).
- **Preparation Time & Dietary Signals:** Estimated preparation time indicators (`15-20 min`) and standardized dietary badges (Veg, Non-Veg, Egg, Vegan).
- **Allergen Disclosures:** Transparent allergen labels (`Allergens: Dairy, Mustard, Gluten`) to protect diners and meet hospitality standards.
- **Dish Descriptions & Localized Notes:** Clear descriptions highlighting ingredients, spices, and preparation styles.

### 2.3 Offers, Combos & Specials
- **Horizontal Highlights Strip:** Dedicated "Specials & Recommended" section spotlighting high-margin and popular items right below the brand header.
- **Promotional Badges:** Eye-catching badges for `Bestseller` (सर्वाधिक लोकप्रिय), `Chef's Special` (शेफ स्पेशल), `Recommended` (सुझावित), and `Today's Special` (आज का विशेष).
- **Strike-Through Discount Pricing:** Transparent savings presentation comparing current selling price against original price (e.g., `₹260` with strikethrough `₹320`, displaying `"Save ₹60"` / `19% OFF`).

### 2.4 Multilingual Digital Menu (Tier 2/3 Localization)
- **Instant Client-Side Language Switcher:** Diners can toggle between **English (`en`)**, **Hindi (`hi`)**, and **Gujarati (`gu`)** with a single tap.
- **Fallback Hierarchy:** Natural resolution through `@autonex/shared`'s `resolveLocalizedText`—if a localized translation is not provided, it seamlessly falls back to the restaurant's base language.
- **Comprehensive Coverage:** Dish names, descriptions, category titles, promotional badges, modifier labels, and UI action buttons all adapt to the selected language.

### 2.5 Server-Side Price & Out-of-Stock Protection
- **Out-of-Stock UI State:** Sold-out items are clearly dimmed with an `"Out of Stock"` badge, and the `"Add"` button is disabled to prevent diner frustration.
- **Zero Client-Side Trust:** Ordering service re-verifies `inStock` flags and re-calculates all line items and modifier addons using integer database paise on the server.
- **Rejection Enforcement:** Out-of-stock items submitted via API or stale browser sessions are strictly rejected with HTTP 409 / `OUT_OF_STOCK`.

### 2.6 Upgraded Printable Table QR PDF
- **Bilingual Customer Instructions:** Formatted with clear, friendly dual-language guidance:  
  `"Scan to View Menu & Order"` / `"No App Required • Smart Digital Menu"`.
- **High-Resolution Vector Output:** Generates clean, production-grade PDF table tents and table stickers for both individual tables and entire dining rooms (`/tables/:id/qr-pdf` and `/tables/qr-pdf/bulk`).

### 2.7 Owner Menu Management (`/dashboard/menu`)
- **Branding Customization Modal:** One-click modal allowing owners to configure cover banner URL, description, pure-veg status, opening hours, theme color, and social links.
- **Item Promotional Badging & Discount Inputs:** Easy checkboxes for Bestseller, Chef's Special, Recommended, and Today's Special, plus an original price input for strike-through discounts.
- **Allergen Disclosure Field:** Simple text input for ingredient allergens (e.g., "Dairy, Nuts").
- **Hindi & Gujarati Translations Tab:** Dedicated tab in the item/category edit modal for localized names and descriptions.
- **"Preview Customer Menu" Action:** Direct link to test the live table QR menu in a new browser tab.

---

## 3. Architecture & Database Changes

### 3.1 PostgreSQL Database Migration
Migration `20261118000400_branded_digital_menu` added the following schema fields:

| Model | Field | Type | Description |
|---|---|---|---|
| `OutletSettings` | `coverImageUrl` | `VarChar(500)` | Banner image URL for restaurant header |
| `OutletSettings` | `description` | `VarChar(500)` | Restaurant bio / customer welcome message |
| `OutletSettings` | `openingHours` | `VarChar(120)` | Operating hours (e.g. 11:00 AM - 11:00 PM) |
| `OutletSettings` | `isPureVeg` | `Boolean` | Pure vegetarian outlet indicator |
| `OutletSettings` | `themeColor` | `VarChar(32)` | Primary brand accent color |
| `OutletSettings` | `socialLinksJson`| `Json?` | Social media profiles (Instagram, Facebook, etc.) |
| `Category` | `description` | `VarChar(500)` | Category subtitle / description |
| `Category` | `translationsJson`| `Json?` | Multilingual translations (`{ hi: { name, ... }, gu: { name, ... } }`) |
| `MenuItem` | `originalPricePaise`| `Int?` | Pre-discount price in integer paise |
| `MenuItem` | `isBestseller` | `Boolean` | Promotional bestseller badge |
| `MenuItem` | `isChefSpecial`| `Boolean` | Chef's special recommendation badge |
| `MenuItem` | `isRecommended`| `Boolean` | Restaurant recommended badge |
| `MenuItem` | `isTodaySpecial`| `Boolean` | Daily special badge |
| `MenuItem` | `allergens` | `VarChar(200)`| Allergen disclosures |
| `MenuItem` | `translationsJson`| `Json?` | Multilingual dish translations |
| `ModifierGroup` | `translationsJson`| `Json?` | Multilingual modifier group translations |
| `ModifierOption`| `translationsJson`| `Json?` | Multilingual option translations |

### 3.2 Row-Level Security (RLS) & Multi-Tenancy
All new tables and fields inherit strict PostgreSQL RLS policies ensuring complete isolation between restaurant tenants. Public table token resolution continues to run under secure cryptographically hashed table tokens.

---

## 4. Verification & Testing Evidence

### 4.1 Automated API Test Suite
Ran full test suite via `pnpm --filter @autonex/api test`:
```
Test Suites: 18 passed, 18 total
Tests:       152 passed, 152 total
Snapshots:   0 total
Time:        15.888 s
```
All unit and integration test suites passed with zero regressions:
- `menus.service.spec.ts` (CRUD with branding, badges, discounts, translations)
- `tables-qr.spec.ts` (Token resolution, QR PDF generation)
- `ordering.service.spec.ts` (Cart price calculations, out-of-stock validation)
- `service-requests.service.spec.ts` (Waiter call and customer requests)
- `tenant-isolation.spec.ts` (RLS security context verification)

### 4.2 Web Client Compilation & Typecheck
Ran TypeScript validation via `pnpm --filter @autonex/web typecheck`:
```
$ tsc --noEmit
Done with 0 errors.
```

### 4.3 End-to-End Live Verification Script
Ran complete end-to-end verification script against active dev servers (`http://localhost:4000` & `http://localhost:3000`):
```
=== STARTING BRANDED DIGITAL MENU END-TO-END VERIFICATION ===

[PASS] Located active Table T1 (cd36545d-eb57-4c1c-9434-50acecbec56f) at Outlet: Main Branch

--- 2. Configuring Outlet Branding Settings ---
[PASS] Outlet branding saved: Cover Banner, Description, Opening Hours, Pure Veg=true, Theme Color, Social Links

--- 3. Configuring Category with Hindi/Gujarati Translations ---
[PASS] Category "Starters" updated with Hindi and Gujarati translations.

--- 4. Creating Food Item with Promotional Badges & Discount ---
[PASS] Dish "Paneer Tikka Angara" configured: Selling ₹260, Original ₹320, Bestseller=true, ChefSpecial=true, Allergens="Dairy, Mustard"

--- 5. Querying GET /api/v1/public/qr/:token ---
[PASS] HTTP 200 OK from Public QR API.

Validating Restaurant Identity & Branding:
  - Outlet Name: "Main Branch"
  - Pure Veg Badge: true
  - Cover Image: Configured
  - Description: "Authentic pure vegetarian cuisine crafted with farm-fresh organic produce."
  - Opening Hours: "11:00 AM - 11:30 PM"
  - Theme Color: "#16a34a"
  - Social Links: {"facebook":"https://facebook.com/swagat_dining","instagram":"https://instagram.com/swagat_dining"}

Validating Category & Multilingual Data:
  - Category Name: "Starters"
  - Hindi Name: "शेफ स्पेशल और तंदूर"
  - Gujarati Name: "શેફ સ્પેશ્યલ અને તંદૂર"

Validating Dish Badges, Discounts & Translations:
  - Dish Name: "Paneer Tikka Angara"
  - Selling Price: ₹260
  - Original Price: ₹320 (Discount: Save ₹60)
  - Badges: Bestseller=true, ChefSpecial=true, Recommended=true
  - Allergens: "Dairy, Mustard"
  - Hindi Translation: "पनीर टिक्का अंगारा" - "दही और अंगारा मसालों में मैरीनेट किया हुआ तंदूरी पनीर।"
  - Gujarati Translation: "પનીર ટીક્કા અંગારા" - "કોલસા પર શેકેલું મસાલેદાર અને સ્વાદિષ્ટ પનીર."

--- 6. Testing Out-of-Stock Protection ---
  - Order submission attempt: HTTP 409, Code: "OUT_OF_STOCK", Message: ""Paneer Tikka Angara" is currently out of stock."
[PASS] Out-of-stock item strictly rejected by order processing service.

--- 7. Testing Printable Table QR PDF ---
  - Status: HTTP 200
  - Content-Type: application/pdf
  - PDF Size: 7857 bytes
  - Valid PDF Format: true
[PASS] Table QR PDF generated successfully with upgraded bilingual guidance.

======================================================
✅ ALL BRANDED DIGITAL MENU UPGRADE CHECKS PASSED 100%
======================================================
```

---

## 5. Live Local URLs for Verification

- **Customer Digital Menu (Table T1):**  
  `http://localhost:3000/t/vU6yGPiHWJMk4cpOGCb_RuOowMyqoDAv22DSnqneByc`
- **Restaurant Menu Management & Branding Customizer:**  
  `http://localhost:3000/dashboard/menu`
- **API Public Table QR Endpoint:**  
  `http://localhost:4000/api/v1/public/qr/vU6yGPiHWJMk4cpOGCb_RuOowMyqoDAv22DSnqneByc`
- **Table T1 Printable Bilingual PDF:**  
  `http://localhost:4000/api/v1/tables/cd36545d-eb57-4c1c-9434-50acecbec56f/qr-pdf`

---

## 6. Conclusion

The **AutoNex Branded Digital Menu & Customer Experience Upgrade** is complete, fully functional, and verified. It delivers an exceptional dining experience for small-city restaurant patrons while giving restaurant owners the tools to project a premium, modern, and multilingual brand.

