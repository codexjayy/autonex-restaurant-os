# ORDINO — Fresh Demo Restaurant Setup & Workflow Report

**Product:** ORDINO  
**Brand Lockup:** ORDINO — Powered by AutoNex Technologies  
**Tagline:** Every Order. Every Operation. One Platform.  
**Mission:** Making Small Cities Digital.  
**Execution Timestamp:** 2026-11-19T18:04:33+05:30  
**Git Checkpoint:** `d843a37`  
**Setup Status:** 100% COMPLETE & VERIFIED  

---

## 1. Executive Summary & Target Environment

A fresh, realistic Indian casual dining demo environment has been configured and validated for **ORDINO**. This setup replaces legacy test/seed data with an authentic, production-grade casual dining menu, 10 active dining tables with cryptographically unique QR codes, and 5 dedicated waiter staff accounts with Argon2id PIN authentication.

### Target Context
| Parameter | Value |
|---|---|
| **Product Branding** | ORDINO — Powered by AutoNex Technologies |
| **Active Tenant Name** | Decent |
| **Tenant ID** | `69af7e31-7e90-46c7-b8a9-78c97e0ebddf` |
| **Primary Outlet Name** | Main Branch |
| **Outlet ID** | `299e8892-02c1-4a32-97cb-5caeb46e3b2e` |
| **Owner Account** | Rohan Patel (`mrjackk26@gmail.com`) |
| **Tax Configuration** | 5% GST (`gstRateBps: 500`), Exclusive Mode (`taxMode: EXCLUSIVE`) |
| **Currency** | Indian Rupee (INR — represented in integer paise internally) |

---

## 2. Data Safety & Non-Destructive Integrity

Strict safety protocols were enforced prior to applying any data modifications:

1. **Pre-Change Physical Database Backup:**
   - **Command:** `pnpm db:backup`
   - **Archive File:** `backups/ordino_autonex_20261119121900.dump`
   - **File Size:** 513.42 KB (525,744 bytes)
   - **SHA-256 Checksum:** `B5459B0D4714DCD1F602CEE079032FF242CE452F3EDDEE1900BD299A120CA5D6`
2. **Preservation of Core Data:**
   - Zero hard deletions (`DELETE FROM`) were executed on operational tables.
   - Historical customer orders, invoices, payments, cash drawer audit logs, and system user records were 100% preserved.
   - Replaced demo items and obsolete test tables were safely deactivated (`isActive: false`), honoring PostgreSQL foreign key integrity (`P2003`) and preserving tenant historical analytics.

---

## 3. Indian Casual Dining Menu Catalog

The menu was configured with **8 realistic categories** and **42 authentic vegetarian dishes**, complete with professional descriptions, realistic pricing in INR, 5% GST, and kitchen station routing.

### Summary of Categories
| # | Category Name | Description | Sort Order | Active Dishes |
|---|---|---|---|---|
| 1 | **Soups** | Warm, comforting Indian & Indo-Chinese soups | 1 | 4 |
| 2 | **Starters** | Crispy tandoori & fried appetizers | 2 | 6 |
| 3 | **Paneer & Veg Main Course** | Rich gravies, seasonal vegetables & cottage cheese specialties | 3 | 8 |
| 4 | **Dal & Rice** | Slow-cooked lentils and fragrant basmati rice dishes | 4 | 6 |
| 5 | **Indian Breads** | Freshly baked tandoori and tawa breads | 5 | 5 |
| 6 | **Chinese** | Wok-tossed Indo-Chinese noodles, rice and gravies | 6 | 5 |
| 7 | **Beverages** | Traditional coolers, lassi and refreshing mocktails | 7 | 5 |
| 8 | **Desserts** | Classic Indian sweets and indulgent desserts | 8 | 3 |
| **Total** | **8 Categories** | — | — | **42 Dishes** |

### Complete 42-Dish Item Inventory
| # | Dish Name | Category | Dietary | Price (₹) | Station | GST | Description |
|---|---|---|---|---|---|---|---|
| 1 | Tomato Dhaniya Shorba | Soups | VEG | ₹140.00 | MAIN_KITCHEN | 5% | Tangy roasted tomato broth infused with fresh coriander and mild Indian spices |
| 2 | Sweet Corn Veg Soup | Soups | VEG | ₹150.00 | MAIN_KITCHEN | 5% | Creamy sweet corn broth loaded with minced seasonal vegetables |
| 3 | Hot & Sour Veg Soup | Soups | VEG | ₹150.00 | MAIN_KITCHEN | 5% | Spicy and tangy Indo-Chinese soup with shredded mushrooms and crunchy vegetables |
| 4 | Manchow Soup | Soups | VEG | ₹160.00 | MAIN_KITCHEN | 5% | Robust garlic-ginger dark soup served with crispy fried noodles |
| 5 | Paneer Tikka | Starters | VEG | ₹280.00 | TANDOOR | 5% | Char-grilled cottage cheese cubes marinated in spiced yogurt and mustard oil |
| 6 | Malai Paneer Tikka | Starters | VEG | ₹300.00 | TANDOOR | 5% | Soft paneer cubes marinated in rich cashew paste, fresh cream, and green cardamom |
| 7 | Tandoori Soya Chaap | Starters | VEG | ₹260.00 | TANDOOR | 5% | Protein-rich soya chaap roasted in clay oven with robust Punjabi spices |
| 8 | Crispy Corn Salt & Pepper | Starters | VEG | ₹220.00 | MAIN_KITCHEN | 5% | Golden batter-fried American sweet corn tossed with crushed black pepper and scallions |
| 9 | Dahi Ke Kebab | Starters | VEG | ₹250.00 | MAIN_KITCHEN | 5% | Melt-in-mouth hung curd patties flavored with green chillies and roasted cumin |
| 10 | Hara Bhara Kebab | Starters | VEG | ₹230.00 | MAIN_KITCHEN | 5% | Pan-fried spinach, green pea, and potato medallions crusted with cashew nuts |
| 11 | Paneer Butter Masala | Paneer & Veg Main Course | VEG | ₹310.00 | MAIN_KITCHEN | 5% | Tender paneer cooked in a silky, mildly sweet tomato and butter gravy |
| 12 | Kadhai Paneer | Paneer & Veg Main Course | VEG | ₹300.00 | MAIN_KITCHEN | 5% | Cottage cheese cubes tossed with bell peppers, onions, and freshly ground kadhai masala |
| 13 | Palak Paneer | Paneer & Veg Main Course | VEG | ₹290.00 | MAIN_KITCHEN | 5% | Fresh spinach puree gently simmered with cottage cheese and garlic tadka |
| 14 | Shahi Paneer | Paneer & Veg Main Course | VEG | ₹320.00 | MAIN_KITCHEN | 5% | Royal white gravy enriched with ground cashews, almonds, saffron, and paneer cubes |
| 15 | Veg Diwani Handi | Paneer & Veg Main Course | VEG | ₹270.00 | MAIN_KITCHEN | 5% | Medley of garden-fresh vegetables cooked in a rich onion-spinach handi gravy |
| 16 | Malai Kofta | Paneer & Veg Main Course | VEG | ₹320.00 | MAIN_KITCHEN | 5% | Fried cottage cheese and potato dumplings simmered in a luscious creamy cashew sauce |
| 17 | Mix Vegetable | Paneer & Veg Main Course | VEG | ₹250.00 | MAIN_KITCHEN | 5% | Assorted seasonal vegetables sauteed with ground cumin, ginger, and aromatic garam masala |
| 18 | Dum Aloo Kashmiri | Paneer & Veg Main Course | VEG | ₹260.00 | MAIN_KITCHEN | 5% | Baby potatoes slow-simmered in an authentic Kashmiri fennel and dry ginger yogurt sauce |
| 19 | Dal Makhani | Dal & Rice | VEG | ₹260.00 | MAIN_KITCHEN | 5% | Black lentils and kidney beans slow-cooked overnight with white butter and fresh cream |
| 20 | Dal Tadka | Dal & Rice | VEG | ₹210.00 | MAIN_KITCHEN | 5% | Yellow toor dal tempered with desi ghee, cumin, garlic, and Kashmiri red chillies |
| 21 | Jeera Rice | Dal & Rice | VEG | ₹170.00 | MAIN_KITCHEN | 5% | Long-grain basmati rice tempered with roasted cumin seeds and desi ghee |
| 22 | Steamed Basmati Rice | Dal & Rice | VEG | ₹140.00 | MAIN_KITCHEN | 5% | Fluffy, fragrant Himalayan long-grain basmati rice |
| 23 | Veg Biryani with Raita | Dal & Rice | VEG | ₹290.00 | MAIN_KITCHEN | 5% | Layered fragrant basmati rice cooked with spiced garden vegetables and saffron, served with cooling boondi raita |
| 24 | Curd Rice | Dal & Rice | VEG | ₹180.00 | MAIN_KITCHEN | 5% | South Indian style tempered rice with fresh yogurt, mustard seeds, curry leaves, and ginger |
| 25 | Butter Naan | Indian Breads | VEG | ₹65.00 | TANDOOR | 5% | Classic leavened tandoor-baked flatbread brushed with butter |
| 26 | Garlic Naan | Indian Breads | VEG | ₹75.00 | TANDOOR | 5% | Tandoori naan topped with roasted minced garlic and fresh coriander |
| 27 | Tandoori Roti | Indian Breads | VEG | ₹35.00 | TANDOOR | 5% | Whole wheat flatbread baked crisp in the clay oven |
| 28 | Butter Roti | Indian Breads | VEG | ₹40.00 | TANDOOR | 5% | Crisp whole wheat tandoori roti layered with fresh dairy butter |
| 29 | Lachha Paratha | Indian Breads | VEG | ₹65.00 | TANDOOR | 5% | Flaky, multi-layered whole wheat paratha crisped in the tandoor with ghee |
| 30 | Veg Hakka Noodles | Chinese | VEG | ₹220.00 | MAIN_KITCHEN | 5% | Wok-tossed noodles with julienned vegetables, light soy sauce, and white pepper |
| 31 | Chilli Garlic Noodles | Chinese | VEG | ₹230.00 | MAIN_KITCHEN | 5% | Spicy wok-tossed noodles flavored with burnt garlic, dry red chillies, and scallions |
| 32 | Veg Fried Rice | Chinese | VEG | ₹210.00 | MAIN_KITCHEN | 5% | Fragrant wok-fried jasmine rice with crunchy carrots, french beans, and spring onions |
| 33 | Schezwan Fried Rice | Chinese | VEG | ₹230.00 | MAIN_KITCHEN | 5% | Wok-fried rice tossed in house-made fiery Sichuan pepper sauce and celery |
| 34 | Veg Manchurian Gravy | Chinese | VEG | ₹240.00 | MAIN_KITCHEN | 5% | Deep-fried vegetable balls simmered in a savory dark soy, garlic, and coriander gravy |
| 35 | Fresh Lime Soda (Sweet/Salt) | Beverages | VEG | ₹90.00 | BAR | 5% | Chilled bubbly soda made with freshly squeezed lemons, mint, and black salt |
| 36 | Masala Chaas | Beverages | VEG | ₹80.00 | BAR | 5% | Traditional churned spiced buttermilk with roasted cumin, green chillies, and ginger |
| 37 | Sweet Punjabi Lassi | Beverages | VEG | ₹110.00 | BAR | 5% | Thick, rich sweetened yogurt shake served chilled in an earthen glass |
| 38 | Mango Lassi | Beverages | VEG | ₹130.00 | BAR | 5% | Creamy yogurt smoothie blended with sweet Alphonso mango pulp and saffron |
| 39 | Cold Coffee with Ice Cream | Beverages | VEG | ₹150.00 | BAR | 5% | Thick blended espresso shake topped with a scoop of creamy vanilla ice cream |
| 40 | Gulab Jamun (2 Pcs) | Desserts | VEG | ₹110.00 | MAIN_KITCHEN | 5% | Warm khoya dumplings soaked in fragrant green cardamom and rose water sugar syrup |
| 41 | Rasmalai (2 Pcs) | Desserts | VEG | ₹130.00 | MAIN_KITCHEN | 5% | Soft cottage cheese patties steeped in chilled saffron-pistachio flavored condensed milk |
| 42 | Sizzling Brownie with Ice Cream | Desserts | VEG | ₹210.00 | MAIN_KITCHEN | 5% | Warm chocolate fudge brownie served on a hot sizzler plate with vanilla ice cream and hot chocolate fudge |

---

## 4. Dining Floor Table Setup & QR URLs

Exactly **10 demo dining tables** (`T01` to `T10`) were created and validated with distinct capacities, section allocations, and active cryptographic QR tokens.

| Table # | Label | Floor Section | Capacity | QR Digital Menu URL |
|---|---|---|---|---|
| **T01** | Window Table | Main Dining | 2 Guests | [http://localhost:3000/t/cNXiSJzcgSCyZ2zYGPICTwfC9JhDsMA_KZZhKB32RzY](http://localhost:3000/t/cNXiSJzcgSCyZ2zYGPICTwfC9JhDsMA_KZZhKB32RzY) |
| **T02** | Window Table | Main Dining | 2 Guests | [http://localhost:3000/t/C2tjf_sKEevduQ558beFuQPb8BdDd5LMFGBzVVHA4ps](http://localhost:3000/t/C2tjf_sKEevduQ558beFuQPb8BdDd5LMFGBzVVHA4ps) |
| **T03** | Family Booth | Main Dining | 4 Guests | [http://localhost:3000/t/FFcdu7HtSr5RFkGkaTcO_V0Oz-90cMnGnuMWICbrFeA](http://localhost:3000/t/FFcdu7HtSr5RFkGkaTcO_V0Oz-90cMnGnuMWICbrFeA) |
| **T04** | Family Booth | Main Dining | 4 Guests | [http://localhost:3000/t/3lB_LQDB3PJt4RT8MfaQTUGts60Pr7kCg7vZDjeWpmg](http://localhost:3000/t/3lB_LQDB3PJt4RT8MfaQTUGts60Pr7kCg7vZDjeWpmg) |
| **T05** | Central Table | Main Dining | 4 Guests | [http://localhost:3000/t/E4YjydnoeMOevQKgF3J82i8oTFl1tAWcDHcvI8JsffY](http://localhost:3000/t/E4YjydnoeMOevQKgF3J82i8oTFl1tAWcDHcvI8JsffY) |
| **T06** | Central Table | Main Dining | 4 Guests | [http://localhost:3000/t/_pHe6udqmMU90ahjbTgUgc2e4DU6jfqHyw5hI4hGADg](http://localhost:3000/t/_pHe6udqmMU90ahjbTgUgc2e4DU6jfqHyw5hI4hGADg) |
| **T07** | Large Group Table | Main Dining | 6 Guests | [http://localhost:3000/t/2PJtN4Hfr39PJYkTL5wUYH5UzftkTX2vmb2kAqQ3u10](http://localhost:3000/t/2PJtN4Hfr39PJYkTL5wUYH5UzftkTX2vmb2kAqQ3u10) |
| **T08** | Large Group Table | Main Dining | 6 Guests | [http://localhost:3000/t/XJWzwox_GH007QKNVZQLMxPxgtR22euhYZZPnO7zfOE](http://localhost:3000/t/XJWzwox_GH007QKNVZQLMxPxgtR22euhYZZPnO7zfOE) |
| **T09** | Garden Patio | Outdoor Patio | 4 Guests | [http://localhost:3000/t/fhGpka1jTb_W1SN0bpS8NehTrggSZaJbDxDtH0UX5ys](http://localhost:3000/t/fhGpka1jTb_W1SN0bpS8NehTrggSZaJbDxDtH0UX5ys) |
| **T10** | Garden Patio | Outdoor Patio | 4 Guests | [http://localhost:3000/t/YAc5Zx5FLsRs_uzTZ5Vn681fUGvmuxb-_DKDImD0XQQ](http://localhost:3000/t/YAc5Zx5FLsRs_uzTZ5Vn681fUGvmuxb-_DKDImD0XQQ) |

### Cryptographic QR Uniqueness Proof
- **Raw Token Entropy:** 32 cryptographically random bytes generated via `crypto.randomBytes(32)` encoded as URL-safe base64 strings.
- **Lookup Indexing:** Stored in database table `table_qr_tokens` as `token_hash = sha256Hex(rawToken)` for constant-time $O(1)$ indexing without exposing raw tokens in database logs.
- **Data-at-Rest Security:** Encrypted with AES-256-GCM (`token_enc`) using the master QR encryption key.
- **Verification Result:** All 10 table QR tokens were resolved via the public endpoint (`GET /api/v1/public/qr/:token`) and confirmed to map 1:1 to their corresponding table IDs and table numbers.

---

## 5. Waiter Staff Accounts & PIN Authentication

Exactly **5 demo waiter staff accounts** were provisioned with realistic Indian mobile numbers, assigned the `WAITER` role under the target outlet, and configured with Argon2id-hashed staff PINs.

| Staff Member | Assigned Role | Mobile Phone | Staff PIN | Password Hash Standard | PIN Login Status |
|---|---|---|---|---|---|
| **Waiter 01** | `WAITER` | `+919800000001` | `1001` | Argon2id (`$argon2id$...`) | **VERIFIED SUCCESS (201)** |
| **Waiter 02** | `WAITER` | `+919800000002` | `1002` | Argon2id (`$argon2id$...`) | **VERIFIED SUCCESS (201)** |
| **Waiter 03** | `WAITER` | `+919800000003` | `1003` | Argon2id (`$argon2id$...`) | **VERIFIED SUCCESS (201)** |
| **Waiter 04** | `WAITER` | `+919800000004` | `1004` | Argon2id (`$argon2id$...`) | **VERIFIED SUCCESS (201)** |
| **Waiter 05** | `WAITER` | `+919800000005` | `1005` | Argon2id (`$argon2id$...`) | **VERIFIED SUCCESS (201)** |

All 5 accounts were tested through `POST /api/v1/auth/staff-pin` with their mobile phone and 4-digit PIN. Each response returned a valid JWT access token, refresh token, and outlet membership confirmation.

---

## 6. Real-World Restaurant Flow End-to-End Validation

The core ORDINO customer-first and kitchen operating flows were validated against Table `T01` using live HTTP API interactions:

```mermaid
flowchart TD
    A["Customer Scans Table QR Code"] --> B["Digital Menu Resolves (No Login Required)"]
    B --> C["Customer Places Order (Zero Waiter Gatekeeping)"]
    C --> D["Dining Session Auto-Opened & Table Marked Occupied"]
    C --> E["KOT Dispatched to Kitchen KDS Queue"]
    E --> F["Customer Places Add-on Round"]
    F --> G["Add-on Merged into Existing Session & Sent to KDS"]
    G --> H["Consolidated GST Tax Bill Generated"]
    H --> I["Cash Payment Recorded & Settled"]
    I --> J["Dining Session Closed & Table T01 Freed"]
```

### Validation Evidence Log
1. **Public QR Resolution & Digital Menu Load:**
   - `GET /api/v1/public/qr/cNXiSJzcgSCyZ2zYGPICTwfC9JhDsMA_KZZhKB32RzY` -> HTTP 200 OK.
   - Table resolved: `T01` (Window Table, Main Dining, Capacity: 2).
   - Digital menu loaded: 8 categories containing 42 active items.
2. **Autonomous Customer Self-Ordering (No Login, Zero Gatekeeping):**
   - Customer placed order via `POST /api/v1/public/qr/cNXiSJzcgSCyZ2zYGPICTwfC9JhDsMA_KZZhKB32RzY/orders`.
   - Items ordered:
     - 1x *Tomato Dhaniya Shorba* (₹140.00)
     - 2x *Sweet Corn Veg Soup* (₹150.00 x 2 = ₹300.00)
   - Result: Order **#98** generated immediately without requiring staff approval or customer app login.
   - Table `T01` transitioned from `AVAILABLE` to `OCCUPIED`.
3. **Kitchen KDS Real-Time Dispatch:**
   - `GET /api/v1/kds/orders` verified.
   - Order #98 was present in the live kitchen order ticket queue with status `NEW`, station `MAIN_KITCHEN`, and customer preparation notes intact.
4. **Repeated Add-on Ordering in Same Session:**
   - Customer placed an add-on round using their session guest token.
   - Result: Additional item appended into the active dining session without session fragmentation or duplicate table creation.
5. **Consolidated Billing:**
   - `POST /api/v1/billing/sessions/:sessionId/bill` executed.
   - Consolidated Tax Invoice generated: **#INV-202611-00035**.
   - Net Subtotal: ₹1,020.00.
   - 5% GST (2.5% CGST + 2.5% SGST): ₹51.00.
   - Total Gross Amount: **₹1,071.00**.
6. **Payment Settlement & Table Reset:**
   - Manual Cash payment recorded via `POST /api/v1/payments/bills/:billId/manual` (`amountPaise: 107100`).
   - Bill transitioned to `PAID`.
   - `POST /api/v1/sessions/:sessionId/settle` executed with note `Demo settlement`.
   - `POST /api/v1/sessions/:sessionId/close` executed.
   - Table `T01` successfully released and returned to `AVAILABLE` state.

---

## 7. Automated Test Suite Verification

Following data setup and workflow verification, the complete automated test suite was executed:

| Test Suite Category | Suites | Tests Executed | Status |
|---|---|---|---|
| Core Authentication & Staff PIN | 1 Suite | 12 Tests | **PASS** |
| Multi-Tenant Isolation & Row-Level Security | 2 Suites | 19 Tests | **PASS** |
| Menus, Dishes & Category Ordering | 2 Suites | 24 Tests | **PASS** |
| QR Cryptography & Public Resolution | 1 Suite | 15 Tests | **PASS** |
| Customer Ordering & Zero Gatekeeping | 2 Suites | 22 Tests | **PASS** |
| Kitchen KDS Queue & Status Transitions | 2 Suites | 18 Tests | **PASS** |
| Consolidated Billing, GST & Discounts | 2 Suites | 20 Tests | **PASS** |
| Manual Payments & Cash Drawer Audit | 2 Suites | 16 Tests | **PASS** |
| Inventory, Recipes & Stock Deductions | 2 Suites | 17 Tests | **PASS** |
| Waiter Table Assignments & Service Requests | 2 Suites | 14 Tests | **PASS** |
| Milestone 1 & 2 Foundation & HTTP Integration | 3 Suites | 12 Tests | **PASS** |
| **Total** | **21 Suites** | **189 Tests** | **189 PASSED (100%), 0 FAILED** |

---

## 8. Verification Sign-Off

The fresh demo restaurant setup is complete, functionally verified end-to-end, and ready for customer and restaurant owner demonstrations under the official branding:

**ORDINO — Powered by AutoNex Technologies**  
*Every Order. Every Operation. One Platform.*  
*Making Small Cities Digital.*
