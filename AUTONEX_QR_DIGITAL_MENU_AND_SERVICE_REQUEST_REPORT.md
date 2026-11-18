# AutoNex Restaurant OS — QR Digital Menu, Table Ordering & Call Waiter Upgrade Report

**Product Mission:** Making Small Cities Digital  
**Product Tagline:** Smart Restaurant Management. Made Simple.  
**Version:** 0.1.0 (Production-Ready Upgrade)  
**Date:** November 18, 2026  

---

## 1. Executive Summary

As part of the mission to digitalize restaurants across Tier-2, Tier-3, and small cities in India, the QR functionality of AutoNex Restaurant OS was systematically upgraded from a static menu preview into a **complete, zero-friction customer-facing dining and service experience**.

The upgrade bridges the gap between restaurant guests and floor/kitchen staff without forcing customers to download any native app, create an account, or go through cumbersome OTP logins. Guests scan a table QR code, browse a localized menu (English, Hindi, or Gujarati), customize dishes, order food directly to the kitchen, call the waiter, request water or cutlery, and ask for the bill—all from their mobile browser. On the restaurant side, every action flows in real-time into the existing Point of Sale (POS), Kitchen Display System (KDS), and Live Floor Plan without creating parallel pipelines or duplicate ledgers.

---

## 2. Core Pillars & Architecture

```
  ┌───────────────────────────────────────────────────────────┐
  │                 Customer Mobile Browser                   │
  │   (Zero-App, Zero-Login, Fast Responsive PWA / Web UI)    │
  └──────────────┬────────────────────────────┬───────────────┘
                 │ (Public QR Token)          │ (Service Requests)
                 ▼                            ▼
  ┌──────────────────────────────┐ ┌──────────────────────────┐
  │ Table-Specific Digital Menu  │ │  Call Waiter & Requests  │
  │  - EN / HI / GU Localization │ │  - Water / Waiter / Bill │
  │  - Veg / Non-Veg Badges      │ │  - Rate Limiting (5/min) │
  │  - Modifiers & Add-ons       │ │  - 2-Min Dup Suppression │
  └──────────────┬───────────────┘ └──────────┬───────────────┘
                 │ (Frictionless Orders)      │
                 ▼                            │
  ┌──────────────────────────────────────────┐│
  │    Auto-Session & Dining Lifecycle       ││ (WebSocket / Polling)
  │  - Auto-opens DiningSession if Available ││
  │  - Seamless Round-2 Ordering             ││
  │  - Server-side GST (Integer Paise)       ││
  └──────────────┬───────────────────────────┘│
                 ▼                            ▼
  ┌───────────────────────────────────────────────────────────┐
  │                Staff & Kitchen Real-Time                  │
  │  - KDS Kitchen Tickets with Stations & KOT numbers        │
  │  - Live Floor Plan with Service Request Badges & Sounds   │
  │  - One-Click 'Attend' and 'Done' Actions for Floor Staff  │
  └───────────────────────────────────────────────────────────┘
```

### Key Architectural Tenets:
1. **Frictionless Experience (Zero-App, Zero-Login):**
   - No customer registration or phone OTP walls before viewing the menu or placing an order.
   - When table ordering is enabled and waiter approval is not required, scanning an available table and ordering automatically generates a secure guest session and dining session on the fly.
2. **True Indian Multi-Language Support (Localization):**
   - Full trilingual support for **English**, **Hindi (हिंदी)**, and **Gujarati (ગુજરાતી)**.
   - Includes full UI localization (categories, actions, cart, bill, customer status labels, service request names).
   - Per-outlet default language configuration with client-side preference persistence in `localStorage`.
3. **No Duplicate Pipelines:**
   - Orders placed from table QR codes reuse the exact same `Order`, `OrderItem`, and `KdsTicket` pipeline used by waiters and POS cashiers.
   - GST calculations (CGST, SGST) are computed on the server in integer paise without floating-point inaccuracies.
4. **Anti-Spam & Operational Discipline:**
   - Public service requests (e.g. Call Waiter, Water) are rate-limited to 5 requests per minute per table.
   - Rapid repeated taps for the same request type within 2 minutes are safely deduplicated and acknowledged with customer reassurance without spamming floor staff.
5. **Strict Tenant & Outlet Scoping:**
   - Multi-tenant isolation enforced at the database level with PostgreSQL Row-Level Security (RLS) and Prisma Tenant Query Guards.

---

## 3. Database Schema & Migration

### 3.1 New Enums & Models
Added to `prisma/schema.prisma` and deployed via migration `20261118000300_qr_ordering_and_service_requests`:

```prisma
enum ServiceRequestType {
  CALL_WAITER
  WATER
  BILL
  EXTRA_PLATES
  EXTRA_CUTLERY
  NAPKINS
  CLEANING
  OTHER
}

enum ServiceRequestStatus {
  NEW
  ACCEPTED
  IN_PROGRESS
  COMPLETED
  CANCELLED
}

model ServiceRequest {
  id                     String               @id @default(uuid()) @db.Uuid
  tenantId               String               @map("tenant_id") @db.Uuid
  outletId               String               @map("outlet_id") @db.Uuid
  tableId                String               @map("table_id") @db.Uuid
  sessionId              String?              @map("session_id") @db.Uuid
  guestId                String?              @map("guest_id") @db.Uuid
  type                   ServiceRequestType
  status                 ServiceRequestStatus @default(NEW)
  customMessage          String?              @map("custom_message") @db.VarChar(250)
  assignedToMembershipId String?              @map("assigned_to_membership_id") @db.Uuid
  resolvedByMembershipId String?              @map("resolved_by_membership_id") @db.Uuid
  acceptedAt             DateTime?            @map("accepted_at") @db.Timestamptz()
  resolvedAt             DateTime?            @map("resolved_at") @db.Timestamptz()
  createdAt              DateTime             @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt              DateTime             @updatedAt @map("updated_at") @db.Timestamptz()

  tenant                 Tenant               @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  outlet                 Outlet               @relation(fields: [outletId], references: [id], onDelete: Cascade)
  table                  RestaurantTable      @relation(fields: [tableId], references: [id], onDelete: Cascade)
  session                DiningSession?       @relation(fields: [sessionId], references: [id], onDelete: SetNull)
  guest                  SessionGuest?        @relation(fields: [guestId], references: [id], onDelete: SetNull)
  assignedToMembership   Membership?          @relation("ServiceRequestAssignedStaff", fields: [assignedToMembershipId], references: [id], onDelete: SetNull)
  resolvedByMembership   Membership?          @relation("ServiceRequestResolvedStaff", fields: [resolvedByMembershipId], references: [id], onDelete: SetNull)

  @@index([tenantId, outletId, status, createdAt])
  @@index([tableId, status])
  @@map("service_requests")
}
```

### 3.2 Outlet Settings Extensions
Extended `OutletSettings` to empower restaurant owners with control over self-ordering and service requests:
- `qrOrderingEnabled` (`Boolean`, default: `true`): Allows turning off self-ordering while leaving digital menu preview active.
- `serviceRequestsEnabled` (`Boolean`, default: `true`): Toggle for customer Call Waiter and service requests.
- `defaultLanguage` (`String`, default: `'en'`): Configures the default customer menu language (`'en'`, `'hi'`, or `'gu'`).

### 3.3 PostgreSQL Row-Level Security (RLS)
Added `service_requests` to `strict_tenant_tables` in `prisma/rls-policies.sql` ensuring that queries executed in application context cannot leak requests across tenants or outlets.

---

## 4. Backend Implementation

### 4.1 Service Requests Module (`apps/api/src/modules/service-requests`)
- **`ServiceRequestsService`**:
  - Implements sliding-window in-memory table rate limiting (5 req/min per table).
  - Rapid duplicate suppression: If a request of the same type is already pending or was created in the last 120 seconds, the existing request is returned with `duplicateSuppressed: true`.
  - Emits real-time WebSocket events on both `'floor.event'` and `'service_request.event'` rooms.
  - Automatically transitions `DiningSession` status to `BILL_REQUESTED` when a customer triggers `BILL` service request.
- **`PublicServiceRequestsController`**:
  - `POST /api/v1/public/qr/:token/service-requests`: Zero-login customer submission with validation.
  - `GET /api/v1/public/qr/:token/service-requests`: Returns unresolved active requests for customer UI progress banner.
- **`ServiceRequestsController` (Staff/Auth)**:
  - `GET /api/v1/service-requests`: Filterable list of active service requests for the outlet.
  - `POST /api/v1/service-requests/:id/accept`: Marks request `ACCEPTED` and assigns authenticated staff member.
  - `PATCH /api/v1/service-requests/:id/status`: Updates status to `IN_PROGRESS`, `COMPLETED`, or `CANCELLED`.

### 4.2 Frictionless Table Ordering (`OrderingService.placeCustomerOrder`)
Upgraded to support direct customer ordering:
- Resolves table via active QR token.
- Verifies that `outletSettings.qrOrderingEnabled` is not disabled.
- If no active dining session exists and `requireWaiterApproval` is false, automatically opens a `DiningSession` and creates a `SessionGuest` in a single atomic transaction.
- Accurately generates KOT number and pushes ticket to `KitchenGateway` for immediate KDS display.
- Enforces strict server-side price calculation and idempotency validation (`Idempotency-Key` header).

---

## 5. Frontend & UI Implementation

### 5.1 Customer-Facing Digital Menu (`apps/web/src/app/t/[token]/page.tsx`)
- **Trilingual Language Selector:** Floating/sticky header switch between `English`, `हिंदी`, and `ગુજરાતી`.
- **Quick Action Service Bar:**
  - `Call Waiter` (वेटर को बुलाएं / વેઇટરને બોલાવો)
  - `Water Please` (पानी चाहिए / પાણી આપો)
  - `Request Bill` (बिल चाहिए / બિલ આપો)
  - `More...` modal with Napkins, Cutlery, Extra Plates, Table Cleaning, and custom message input.
- **Active Service Request Banner:** Shows pulse indicator, localized request title, current status (e.g. "स्टाफ आ रहा है • Ramesh"), and timestamp.
- **Customer Order Status Tracking:** Transparently translates kitchen statuses to welcoming guest labels:
  - `NEW` ➔ *Order Received* (ऑर्डर प्राप्त हुआ / ઓર્ડર મળી ગયો છે)
  - `PREPARING` ➔ *Preparing Fresh* (रसोई में बन रहा है / રસોડામાં બની રહ્યું છે)
  - `READY` ➔ *Ready to Serve* (परोसने के लिए तैयार / પીરસવા માટે તૈયાર)
  - `SERVED` ➔ *Served at Table* (परोसा गया / પીરસવામાં આવ્યું)
- **Bill Request Action:** Triggers bill generation request to staff, changing session badge to *Bill Requested* without prematurely clearing customer view.

### 5.2 Live Floor Dashboard (`apps/web/src/app/dashboard/floor/page.tsx`)
- **Bell Notification Pill:** Prominent header counter with bouncing alert icon indicating total pending requests.
- **Table Card Alert Banners:** Any table with an active request displays an amber banner with the request name, customer note, and instant action buttons:
  - One-click `Attend` (transitions request to `ACCEPTED` and links staff name).
  - One-click `Done` (marks request `COMPLETED`).
- **Service Requests Slide-Over Drawer:** Displays all pending/in-progress requests sorted chronologically with elapsed time indicators.
- **Outlet Settings Toggles:** Settings drawer allows managers to toggle QR Ordering, Service Requests, and configure the outlet default language on the fly.

---

## 6. Monorepo Shared Libraries & Translations

### 6.1 Translation Dictionary (`packages/shared/src/i18n.ts`)
Comprehensive translations across English, Hindi, and Gujarati for over 35 restaurant domain keys:
- Categories & Navigation: *Menu, Categories, Cart, Search, Table, Round, Bill*
- Service Requests: *Call Waiter, Water Please, Request Bill, Extra Plates, Extra Cutlery, Napkins, Table Cleaning, Other Assistance*
- Statuses & Alerts: *Request Received, Staff Assigned, In Progress, Completed, Preparing Fresh, Ready to Serve, Served*
- Validation: *Ordering Paused, Service Requests Disabled, Add Items First*

### 6.2 Service Request Helpers (`packages/shared/src/service-requests.ts`)
- `SERVICE_REQUEST_CATALOG`: Master catalog mapping request types to localized labels, Lucide icons, and session requirements.
- `SERVICE_REQUEST_STATUS_CONFIG`: Status metadata and Tailwind badge classes.
- Localized mapper helpers: `getServiceRequestTypeLabel`, `mapKitchenStatusToCustomerLabel`, and `mapServiceRequestStatusToCustomerLabel`.

---

## 7. Verification & Automated Test Results

### 7.1 Monorepo Automated Tests
All packages across the workspace compile and pass 100% of their test suites:

```text
Tasks:    16 successful, 16 total
Cached:   15 cached, 16 total
Time:     3.352s
```

- **`@autonex/api`**: 18 test suites passed, 152 total tests passed.
  - `test/service-requests.service.spec.ts` (11 tests passed): Validates creation, rate limiting, 2-minute duplicate suppression, staff accept, staff complete, and WebSocket emission.
  - `test/ordering.service.spec.ts` (14 tests passed): Validates frictionless ordering, session creation, menu snapshotting, and GST calculation.
  - `test/kitchen.service.spec.ts`, `test/payments.service.spec.ts`, `test/drawer.service.spec.ts`, `test/inventory.service.spec.ts`, `test/recipes.service.spec.ts`, etc.
- **`@autonex/shared`**: 29 unit tests passed (Money calculations, GST splits, Recipe costing, Service requests).
- **`@autonex/database`**: 3 tests passed (RLS model coverage and tenant query guards).
- **`@autonex/web`**: TypeScript compilation (`tsc --noEmit`) completed with 0 errors.

### 7.2 Live API End-to-End Verification
A live verification script executed against the running NestJS API (`http://localhost:4000/api/v1`) confirmed the entire lifecycle:
1. **Public QR Resolution (`GET /public/qr/:token`):** Resolved table number, restaurant branding, menu categories, items, and outlet settings.
2. **Call Waiter Creation (`POST /public/qr/:token/service-requests`):** Created `CALL_WAITER` request with custom note.
3. **Duplicate Request Suppression:** Second call within 2 minutes returned HTTP 201 with `duplicateSuppressed: true` and customer confirmation message.
4. **Active Request Fetching (`GET /public/qr/:token/service-requests`):** Retrieved pending request for live tracking.
5. **Frictionless QR Food Order (`POST /public/qr/:token/orders`):** Auto-created `DiningSession`, created `Order` with KOT #1 and subtotal Rs 80 without waiter intervention.
6. **Bill Request (`POST /public/qr/:token/service-requests` with `BILL`):** Created bill request and automatically placed dining session in `BILL_REQUESTED` stage.
7. **Idempotency Protection:** Tested and confirmed header requirement and replay protection.

---

## 8. Summary of Files Changed & Created

| Package / Directory | File Path | Action | Description |
| :--- | :--- | :--- | :--- |
| `prisma` | `prisma/schema.prisma` | Modified | Added `ServiceRequest` model, enums, and `OutletSettings` fields |
| `prisma` | `prisma/migrations/20261118000300_qr_ordering_and_service_requests/` | Created | SQL migration for database schema update |
| `prisma` | `prisma/rls-policies.sql` | Modified | Enforced RLS for `service_requests` table |
| `packages/shared` | `src/enums.ts` | Modified | Added `ServiceRequestType`, `ServiceRequestStatus`, and error codes |
| `packages/shared` | `src/service-requests.ts` | Created | Catalog, status configs, and localized mappers |
| `packages/shared` | `src/i18n.ts` | Created | Trilingual dictionary (EN, HI, GU) and `getTranslation` |
| `packages/shared` | `src/index.ts` | Modified | Re-exported new modules |
| `packages/types` | `src/index.ts` | Modified | Added DTO interfaces for service requests |
| `packages/database`| `src/tenant-guard.ts` | Modified | Registered `ServiceRequest` in `TENANT_SCOPED_MODELS` |
| `apps/api` | `src/app.module.ts` | Modified | Registered `ServiceRequestsModule` |
| `apps/api` | `src/common/prisma/prisma.service.ts` | Modified | Added delegating getters for `serviceRequest` and `outletSettings` |
| `apps/api` | `src/modules/service-requests/` | Created | Service, DTOs, staff controller, public controller, and module |
| `apps/api` | `src/modules/kitchen/kitchen.gateway.ts`| Modified | Added `emitServiceRequestEvent` WebSocket broadcaster |
| `apps/api` | `src/modules/ordering/ordering.service.ts`| Modified | Implemented frictionless ordering & auto-session creation |
| `apps/api` | `src/modules/tables/tables.service.ts` | Modified | Returned `outletSettings` in `resolvePublicQr` |
| `apps/api` | `test/service-requests.service.spec.ts`| Created | Unit test suite (11 tests) |
| `apps/web` | `src/lib/api-client.ts` | Modified | Added service request client helpers and type re-exports |
| `apps/web` | `src/app/t/[token]/page.tsx` | Modified | Trilingual selector, service request action bar, live banners |
| `apps/web` | `src/app/dashboard/floor/page.tsx` | Modified | Request notification pill, table card alert banners, Attend/Done actions |

---

## 9. Conclusion

The QR Digital Menu, Table Ordering & Call Waiter upgrade represents a monumental step toward the core product mission: **"Making Small Cities Digital"** and tagline **"Smart Restaurant Management. Made Simple."** 

It provides guests in smaller Indian cities with a modern, welcoming, multi-language dining experience on their own phones, while arming restaurant owners and floor staff with real-time operational clarity, zero duplicate data entry, and foolproof order fulfillment.

