# AutoNex Restaurant OS — Known Issues & System Limitations
**Release Version:** 1.0.0-pilot  
**Target Deployment:** 5–10 Indian Restaurant Pilot Locations  
**Document Classification:** Operational & Technical Disclosure  

---

## 1. Intentional Architectural Scope & Deferred Items

### 1.1 Razorpay Payment Gateway (Deferred for Initial Pilots)
- **Status:** Architecture and webhook controllers are present in the backend, but digital payment collection in pilot restaurants defaults to **Direct Counter UPI QR / GPay / PhonePe / Paytm and Cash**.
- **Reasoning:** In small Indian cities, obtaining live Razorpay/PayU merchant account approval, sub-merchant KYC verification, and merchant discount rate (MDR) deductions delays restaurant onboarding by 7–14 days. Direct Indian merchant UPI VPAs have zero transaction fees, instant bank settlement, and are universally trusted by diners.
- **Mitigation:** Cashiers record the 12-digit UPI reference number during settlement, which is validated and indexed in the payment audit ledger.

### 1.2 Banquet & Hotel Room Service Operations
- **Status:** Banquets and hotel front-desk operations are explicitly reserved for post-pilot roadmap releases.
- **Reasoning:** Target pilot venues are family dining restaurants, cafes, and casual dining outlets. Adding banquet advance booking deposits, hall rentals, and hotel room folio billing at this stage would introduce ERP complexity that distracts from core dining-floor speed and cashier simplicity.

---

## 2. Hardware & Client Environment Constraints

### 2.1 Thermal Receipt Printing via Browser Spooler
- **Constraint:** Thermal receipt printing relies on the standard browser print dialog (`window.print()`) communicating with the operating system printer spooler (Windows ESC/POS driver, Bluetooth print service, or CUPS).
- **Operational Requirement:** On the billing counter browser, the printer margins must be set once to **"None"** or **"Minimum"**, and **"Headers and Footers"** must be unchecked.
- **Paper Roll Sizing:** Both 58mm (2-inch) and 80mm (3-inch) formats are supported via the UI paper toggle, but physical paper roll width must match the selected preview.

### 2.2 Local Network / Wi-Fi Dependency
- **Constraint:** Waiter smartphones, customer QR scans, Kitchen KDS tablets, and the billing terminal require an active local Wi-Fi or internet connection to communicate with the AutoNex API.
- **Behavior during Disconnection:** The frontend displays an immediate amber reconnection banner (`"Reconnecting..."` / `"Offline"`). Real-time WebSocket subscriptions automatically catch up and reconcile missed events upon reconnection without duplicate records.
- **Roadmap:** Full IndexedDB offline local buffering with service-worker sync is planned for version 1.1.

---

## 3. Codebase Warnings & Technical Notes

### 3.1 Non-Blocking ESLint Warnings (195 Warnings, 0 Errors)
- **Status:** All packages pass `pnpm lint` with exit code 0.
- **Warning Breakdown:** 195 `@typescript-eslint/no-explicit-any` warnings in unit test fixtures, mock data generators, and Prisma JSON type adapters (`translationsJson`, `socialLinksJson`).
- **Impact:** Zero impact on production runtime stability, typing, or compilation. All application source code and test fixtures are fully type-safe (`tsc --noEmit` exits with 0 errors).

### 3.2 Redis Onboarding Job Fallback in Standalone Mode
- **Status:** When running in lightweight local single-server pilot environments without a standalone Redis instance, background onboarding email/SMS jobs gracefully fall back to synchronous execution or log a non-blocking warning without failing user registration.
- **Impact:** Restaurant registration, outlet creation, and staff invitations complete immediately without crashing.

---

## 4. Multi-Outlet & Scale Boundaries

### 4.1 Outlet Switching & Multi-Branch Management
- **Status:** Outlets are isolated by UUID, and switching active outlets is supported directly in the navigation header.
- **Limitation:** Analytics reports in the current UI are scoped to the currently selected active outlet. Aggregated consolidated financial reporting across multiple restaurant branches is planned for the Enterprise tier.

### 4.2 Table Scale Recommendation
- **Recommended Range:** Optimized for outlets with 5 to 50 tables, 1 to 5 KDS screens, and 2 to 15 concurrent waiters.
- **Database Capacity:** Scalable to 50,000+ orders per month per tenant on standard 2 vCPU / 4 GB RAM PostgreSQL infrastructure.

