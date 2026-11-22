# @autonex/ui — ORDINO POS Design System & Primitives

`@autonex/ui` provides a POS-grade, high-density, touch-optimized design system built specifically for restaurant counter terminals, waiter tablets, and Kitchen Display Systems (KDS).

## Design Tokens

### 1. Brand & Semantic Colors

- **Primary Brand Orange:** `hsl(24, 95%, 47%)` / `#f97316`
- **Success:** `hsl(158, 64%, 42%)` (Completed, Settled, Active)
- **Warning:** `hsl(38, 92%, 50%)` (Held, Expiring, Bill Requested Pulse)
- **Destructive / Danger:** `hsl(0, 78%, 50%)` (Voided, Overdue, Late KOT)
- **Info:** `hsl(201, 96%, 32%)` (Direct Delivery, In-Transit)

### 2. Multi-Theme Architecture

- **Light Theme (Default):** Clean, high-legibility day POS operations.
- **Dark Theme (`.dark`):** Night service, bar stations, dimly lit restaurant environments.
- **KDS High-Contrast Mode (`.high-contrast`):** Ultra-high contrast ($> 15:1$ ratio) with pitch-black backdrop, high-visibility yellow headers, and high-legibility station cards readable from 1–2 metres away on 10-inch tablets.

### 3. Typography & Numerals

- **Font Stack:** `'Inter', 'Noto Sans Devanagari', 'Noto Sans Gujarati', sans-serif` for native multilingual menu and receipt rendering.
- **Tabular Numerals (`tabular-nums`):** Monospaced numeric alignment on prices, quantities, and elapsed kitchen timers.
- **Touch Ergonomics:** Minimum $44 \times 44$px interactive hit targets for all critical touch buttons.

---

## Component Catalog & Primitives

| Component              | Purpose                       | Key Features                                                                                                                                      |
| :--------------------- | :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`Button`**           | Base interactive touch button | 6 variants (`default`, `outline`, `secondary`, `destructive`, `ghost`, `link`), 4 sizes (`sm`, `default`, `lg`, `icon`), $\ge 44$px touch padding |
| **`Badge`**            | Category & status indicator   | Includes specialized `veg`, `nonveg`, `egg`, and `highContrast` variants with dot markers                                                         |
| **`Money`**            | Tabular Indian Rupee display  | Formats `paise` into `₹1,250.50`, supports `compact` format (`1.2L`, `45k`), enforces `tabular-nums`                                              |
| **`Numpad`**           | POS touch numeric keypad      | $\ge 48$px touch targets, quick cash chips (₹100, ₹200, ₹500, exact), backspace, decimal handling                                                 |
| **`Stepper`**          | Quantity +/- counter          | Touch-sized $\ge 44$px increment/decrement with min/max safety limits                                                                             |
| **`SegmentedControl`** | Pill toggle switch            | Accessible radio group, icon support, badge counters (e.g. Dine-In / Takeaway / Delivery)                                                         |
| **`Dialog`**           | Accessible modal dialog       | Focus trap, backdrop blur, escape key dismissal, accessible ARIA modal                                                                            |
| **`Sheet` / `Drawer`** | Slide-out tray                | 4 sides (`bottom` for mobile modifiers, `right` for hold/recall ticket drawer)                                                                    |
| **`Tabs`**             | Tab navigation container      | Uncontrolled & controlled modes with keyboard arrow navigation                                                                                    |
| **`Toast`**            | Notification dispatcher       | `ToastProvider` with `useToast()` helper (`success`, `error`, `warning`, `info`)                                                                  |
| **`Tooltip`**          | Hover & focus hint            | Non-intrusive tooltip with 4 placement options                                                                                                    |
| **`Command`**          | Global search palette         | Keyboard fuzzy navigation (`ArrowUp`/`ArrowDown`/`Enter`) for menu items and tables                                                               |
| **`DataTable`**        | Filterable & sortable table   | Column header sorting, pagination controls, responsive empty state                                                                                |
| **`Skeleton`**         | Loading placeholder           | Pulse animation matching card, table, and list dimensions                                                                                         |
| **`EmptyState`**       | Zero-data placeholder         | Customizable icon, title, description, and call-to-action button                                                                                  |
| **`Banner`**           | Critical system bar           | `offline`, `warning`, `danger`, `success` notification bar with action slot                                                                       |
| **`Kbd`**              | Keyboard shortcut key         | Stylized keyboard key badge for desktop POS shortcuts (`F2`, `Esc`, `Enter`)                                                                      |
