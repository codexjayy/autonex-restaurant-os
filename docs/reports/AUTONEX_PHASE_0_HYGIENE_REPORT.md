# ORDINO — Phase 0 Hygiene & Foundation Report

**Product:** ORDINO — Powered by AutoNex Technologies  
**Phase:** Phase 0 — Repo Hygiene, Tooling & Foundation  
**Status:** Completed & Verified  
**Date:** November 22, 2026  

---

## 1. Executive Summary

Phase 0 establishes the engineering hygiene, repository organization, pre-commit enforcement, and contributing guidelines required to scale ORDINO into a best-in-class multi-tenant restaurant POS platform. All temporary artifacts, cache files, build outputs, and untracked binary dumps have been purged and git-ignored. The repository root has been decluttered to retain only canonical architecture and setup documentation, with all 37 historical reports migrated to `docs/reports/`. Tooling, formatting, linting, typechecking, and unit tests have been verified across all 9 workspaces in the monorepo.

---

## 2. Repo Organization & Clean Root

### 2.1 Preserved Root Documentation
As mandated by the engineering specifications, the repo root contains only 7 core architectural markdown documents:
1. `README.md` — Overview, monorepo architecture, and links to documentation.
2. `prd.md` — Product Requirements Document.
3. `plan.md` — Implementation and phase execution plan.
4. `architecture.md` — System architecture and service boundaries.
5. `database.md` — Database design, schema patterns, and RLS specifications.
6. `api.md` — API contracts and endpoint documentation.
7. `setup.md` — Local development setup and operational instructions.

### 2.2 Relocated Reports
All 37 root-level audits, gap reports, and verification documents were moved to `docs/reports/` using `git mv` to preserve git history.

### 2.3 Gitignore & Untracking
The `.gitignore` configuration was updated and the following directories/files were untracked:
- `.turbo/` build caches.
- `*.tsbuildinfo` TypeScript build cache files.
- `apps/api/uploads/tenants/*` (retaining directory structure via `.gitkeep`).
- `backups/*.dump` database dumps (retaining `backups/.gitkeep`).
- `test-results/` and Playwright run artifacts.

---

## 3. Developer Tooling & Code Quality Configuration

### 3.1 EditorConfig (`.editorconfig`)
Configured universal editor settings:
- UTF-8 charset, LF line endings, 2-space indentation.
- Trim trailing whitespace and insert final newline.

### 3.2 Prettier (`.prettierrc.json` & `.prettierignore`)
Configured project-wide formatting standards:
- Single quotes (`singleQuote: true`), trailing commas (`trailingComma: "all"`), 100 print width, 2-space tabs.
- `.prettierignore` configured to exclude `node_modules`, `.turbo`, `.next`, `dist`, `prisma/migrations`, and `docs/reports/`.
- Prettier executed across all workspaces; all files verified compliant (`pnpm format:check`).

### 3.3 Pre-commit Hooks & Lint-Staged
- `.lintstagedrc.json`: Formats staged TypeScript, JavaScript, JSON, YAML, and Markdown files prior to commit.
- `.githooks/pre-commit`: Runs `npx lint-staged`.
- Git hooks path initialized via `git config core.hooksPath .githooks`.

### 3.4 CI Enforcement
- `.github/workflows/ci.yml` updated to include `pnpm format:check` alongside `pnpm lint`, `pnpm typecheck`, and `pnpm test`.

---

## 4. Contributing Guidelines (`docs/CONTRIBUTING.md`)

`docs/CONTRIBUTING.md` was authored to codify the 12 non-negotiable engineering rules:
1. **Integer Paise for Money:** All currency amounts stored and computed in integer paise; never floating-point rupees.
2. **Row-Level Security (RLS) & Tenant Isolation:** Every tenant table must include `tenantId`; all queries must go through tenant-guarded clients.
3. **Idempotency:** All mutating financial, order, payment, and inventory operations require idempotency keys.
4. **RBAC & Least Privilege:** All endpoints protected by explicit permissions defined in `packages/permissions`.
5. **Comprehensive Audit Logging:** Security, financial, void, refund, discount, and administrative actions must emit immutable `AuditLog` records.
6. **Strict Input Validation & Security:** Payloads validated using Zod schemas (`packages/validation`); parameterized queries only.
7. **Test Discipline:** Tests must never be deleted or weakened; new functionality must include unit and integration tests.
8. **Forward-Only Database Migrations:** No schema drift or breaking migrations.
9. **Clean Repository Root:** Only the 7 core markdown files at root; reports belong in `docs/reports/`.
10. **Modular Scope & File Size Discipline:** UI pages must not exceed ~400 lines; complex interfaces broken into modular components.
11. **Razorpay Mock Mode Guarantee:** Razorpay integration stays in mock/test provider mode until live KYC completion.
12. **POS Touch Ergonomics Bar:** Touch targets minimum 44px; order creation achievable in <= 6 taps / < 15 seconds.

---

## 5. Monorepo Verification & Quality Gates

The full test and build suite was executed across all 9 workspaces:

| Check | Tool / Scope | Result | Details |
|---|---|---|---|
| **Format Check** | Prettier (`pnpm format:check`) | **PASS** | 100% files conform to Prettier code style |
| **Lint** | ESLint (`pnpm lint`) | **PASS** | 16/16 Turbo tasks passed, 0 errors |
| **Typecheck** | `tsc --noEmit` (`pnpm typecheck`) | **PASS** | 16/16 Turbo tasks passed across all 9 packages, 0 errors |
| **Unit & Integration Tests** | Jest / Node test runner (`pnpm test`) | **PASS** | 16/16 Turbo tasks passed, 22/22 API test suites (196 tests) passed |

---

## 6. Phase 0 Sign-Off
Phase 0 is complete and all artifacts are committed to git.
Awaiting user review and authorization to proceed with **Phase 1: Core POS Dine-in & Counter Service Engine**.

