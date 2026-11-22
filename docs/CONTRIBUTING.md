# ORDINO / AutoNex Restaurant OS — Contributing Guidelines

All contributors and engineers working on the ORDINO / AutoNex Restaurant OS codebase must adhere strictly to these non-negotiable engineering rules and standards.

---

## Non-Negotiable Engineering Rules

### 1. Money & Mathematical Precision (Integer Paise Everywhere)

- Store, compute, and transmit all monetary values strictly in integer paise (`1 INR = 100 paise`), never JavaScript floats.
- Always reuse and extend `packages/shared` billing and money calculation helpers (`calculateBillTotalsPaise`, `computeItemWiseGstBreakdown`, `roundHalfUpPaise`).
- Every new financial rule, discount logic, tax mode, or bill line computation must include unit tests verifying rounding edge cases (fractions of a paisa, odd discount splits, half-up rounding).

### 2. Multi-Tenant Isolation & Row-Level Security (RLS)

- Every new database table must include a `tenantId` (`tenant_id` UUID) column, and an `outletId` (`outlet_id` UUID) where operationally relevant.
- All Prisma schema changes must have:
  1. A forward Prisma migration.
  2. Matching PostgreSQL Row-Level Security (RLS) policies added to `prisma/rls-policies.sql`.
  3. Automated tenant isolation and RLS test cases added to `apps/api/test/tenant-isolation.spec.ts` and `apps/api/test/rls-policies.spec.ts`.
- No application query or service method may bypass tenant context; all tenant database operations must execute within `runInTenantTx` using `TenantContextService` AsyncLocalStorage.

### 3. Idempotency on Mutating Financial Operations

- Every endpoint and service method that creates or modifies orders, bills, payments, refunds, cash drawer entries, or table transfers must accept and enforce an idempotency key (following the `Order.idempotencyKey` pattern).
- Requests retried with the exact same idempotency key must return the previous successful result safely without duplicate deductions, bills, or payment attempts.

### 4. RBAC & Least Privilege

- Every new system permission must be formally declared in `packages/permissions`:
  - Defined in `PERMISSION_CATALOG`.
  - Mapped into the appropriate roles in `SYSTEM_ROLE_DEFINITIONS`.
  - Validated by unit tests in `packages/permissions`.
- Enforce permissions on all controller routes using `@RequirePermissions(...)` alongside `@Roles(...)`. Apply the principle of least privilege by default.

### 5. Comprehensive Audit Logging

- Every sensitive operational and administrative action must write an immutable `AuditLog` row recording:
  - `tenantId`
  - `actorUserId` and `actorRole`
  - `action` (e.g. `BILL_VOIDED`, `ITEM_CANCELLED_AFTER_KOT`, `DISCOUNT_OVERRIDDEN`, `TABLE_TRANSFERRED`, `TABLE_MERGED`, `REFUND_ISSUED`)
  - `beforeJson` and `afterJson` capturing full state diff
  - `reason` (from a validated reason catalog or staff note)
  - `ipAddress` and client device metadata

### 6. Strict Security, Validation & Input Sanitization

- All HTTP request payloads must be strictly validated using `class-validator` DTOs or Zod schemas with `whitelist: true` and `forbidNonWhitelisted: true`.
- Rate-limit sensitive authentication, PIN verification, and payment routes.
- Never log secrets, customer PII, tokens, or PINs in plaintext.
- Keep Helmet headers and CORS origin restrictions strictly configured.
- No production secrets or test credentials in git. Production runtime must refuse `dev_only_*` placeholder secrets.

### 7. Rigorous Test Verification

- Never weaken, skip (`it.skip`), or delete existing tests to force a build to pass.
- Add unit, service integration, and RLS isolation tests for every new feature or bugfix.
- Before committing or opening a pull request, execute and verify all required gates:
  ```bash
  pnpm lint
  pnpm typecheck
  pnpm test
  pnpm build
  pnpm --filter @autonex/api test:rls
  pnpm --filter @autonex/web test:e2e
  ```

### 8. Database Migrations

- Migrations must be forward-only and safe on existing tenant data (e.g., providing sensible defaults for new non-null columns).
- Never introduce destructive drops or column renames without an explicit multi-step deployment plan and verified backup drill.

### 9. Documentation Discipline

- Whenever schema changes occur, update:
  - `database.md`
  - `docs/database/schema.md`
- Whenever API endpoints are added or updated, update `api.md`.
- Document feature additions under `docs/product/phase-N-*.md`.
- **Do NOT add new `*_REPORT.md` files at the repository root.** All audit logs and completion reports belong inside `docs/reports/`.

### 10. Scope Discipline & Modular Architecture

- Maintain small, reviewable commits using conventional commits:
  - `feat(<module>): <description>`
  - `fix(<module>): <description>`
  - `chore(<module>): <description>`
- Avoid bloating existing page files. Decompose large UI screens into modular components under `apps/web/src/components/<feature>/`.
- If an existing implementation conflicts with these rules or requirements are ambiguous, clarify before proceeding.

### 11. Razorpay Integration Status

- Razorpay remains in **MOCK mode** during development.
- Do not invent live API credentials or initiate live merchant transactions.

### 12. POS Product & Touch Ergonomics Bar

- Critical staff actions (order item, bump KOT, split bill, take payment) must take **2 to 3 taps maximum**.
- Large touch targets (minimum 44px by 44px) readable at arm's length on counter tablets.
- Fast, one-handed mobile layouts for waiter order taking (390px mobile screens).
- Multilingual and Hinglish-friendly labels where restaurant staff and kitchen screens interact.
