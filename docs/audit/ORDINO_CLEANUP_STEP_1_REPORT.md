# ORDINO Cleanup — Step 1: Verified Dead Frontend Code Report

**Date:** 2026-12-10
**Basis:** [ORDINO_PRD_ALIGNMENT_AUDIT.md](./ORDINO_PRD_ALIGNMENT_AUDIT.md)
**Scope:** Strictly Step 1 (Verified unused frontend files & `@tanstack/react-query` removal only). Zero routes, sidebar buttons, backend files, Prisma schemas, migrations, RLS policies, or API contracts modified.

---

## 1. Candidate Reference Verification Summary

Before deleting any candidate, the entire repository (`*.ts`, `*.tsx`, `*.js`, `*.cjs`, `*.mjs`, `*.json` excluding `node_modules`, `.next`, `dist`, `.git`) was scanned for symbol and path references:

| Candidate                                                                                                             | Reference Check Result                                                                                                                                                                                                         | Verdict                                                                                             |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `apps/web/src/components/thermal-receipt-modal.tsx`                                                                   | 0 external references across repo                                                                                                                                                                                              | **Deleted**                                                                                         |
| `apps/web/src/components/pos/counter-token-modal.tsx`                                                                 | 0 external references across repo                                                                                                                                                                                              | **Deleted**                                                                                         |
| `apps/web/src/components/pos/delivery-order-dialog.tsx`                                                               | 0 external references across repo                                                                                                                                                                                              | **Deleted**                                                                                         |
| `apps/web/src/components/pos/table-merge-modal.tsx`                                                                   | 0 external references across repo                                                                                                                                                                                              | **Deleted**                                                                                         |
| `apps/web/src/features/kds/components/kds-ticket-card.tsx`                                                            | Only re-exported in `features/kds/index.ts`; `kds/page.tsx` does not import `KdsTicketCard`                                                                                                                                    | **Deleted** + barrel updated                                                                        |
| `apps/web/src/features/floor/components/*` (`floor-section-tabs.tsx`, `floor-table-card.tsx`, `floor-table-grid.tsx`) | Only cross-referenced internally & exported in unused `features/floor/index.ts`                                                                                                                                                | **Deleted** + barrel updated                                                                        |
| `apps/web/src/features/floor/hooks/use-floor-data.ts`                                                                 | 0 external imports (`dashboard/floor/page.tsx` fetches directly); exported only in unused `features/floor/index.ts`                                                                                                            | **Deleted** + barrel updated                                                                        |
| `apps/web/src/features/floor/types/floor.types.ts`                                                                    | Only imported by deleted legacy floor components & `features/floor/index.ts`                                                                                                                                                   | **Deleted** + barrel updated                                                                        |
| `apps/web/src/lib/kds-i18n.ts`                                                                                        | 0 references across repo                                                                                                                                                                                                       | **Deleted**                                                                                         |
| `apps/web/src/providers/query-provider.tsx`                                                                           | Only imported by `apps/web/src/app/layout.tsx` (`AppProviders`); `AppProviders` wrapped `<ServiceWorkerProvider><ToastProvider>{children}</ToastProvider></ServiceWorkerProvider>` in addition to unused `QueryClientProvider` | **Deleted** after preserving `<ServiceWorkerProvider>` + `<ToastProvider>` directly in `layout.tsx` |
| `@tanstack/react-query` (`apps/web/package.json`)                                                                     | Only imported in deleted `query-provider.tsx`; 0 `useQuery` or `useMutation` references anywhere in workspace                                                                                                                  | **Removed** via `pnpm --filter @autonex/web remove @tanstack/react-query --offline`                 |

---

## 2. Files Deleted (12 files + 3 empty directories)

- `apps/web/src/components/thermal-receipt-modal.tsx`
- `apps/web/src/components/pos/counter-token-modal.tsx`
- `apps/web/src/components/pos/delivery-order-dialog.tsx`
- `apps/web/src/components/pos/table-merge-modal.tsx`
- `apps/web/src/features/kds/components/kds-ticket-card.tsx`
- `apps/web/src/features/floor/components/floor-section-tabs.tsx`
- `apps/web/src/features/floor/components/floor-table-card.tsx`
- `apps/web/src/features/floor/components/floor-table-grid.tsx`
- `apps/web/src/features/floor/hooks/use-floor-data.ts`
- `apps/web/src/features/floor/types/floor.types.ts`
- `apps/web/src/lib/kds-i18n.ts`
- `apps/web/src/providers/query-provider.tsx`
- Empty directories removed: `apps/web/src/features/floor/components/`, `apps/web/src/features/floor/hooks/`, `apps/web/src/features/floor/types/`

---

## 3. Files Modified (Exports, Imports & Package Manifest)

| File Path                                                                                     | Change                                                                                                              |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [apps/web/src/app/layout.tsx](../../apps/web/src/app/layout.tsx)                              | Replaced `AppProviders` (`query-provider.tsx`) with direct `<ServiceWorkerProvider>` + `<ToastProvider>` wrapper    |
| [apps/web/src/features/kds/index.ts](../../apps/web/src/features/kds/index.ts)                | Removed `export * from './components/kds-ticket-card';` while preserving `kds.types`, `kds-header`, `use-kds-audio` |
| [apps/web/src/features/floor/index.ts](../../apps/web/src/features/floor/index.ts)            | Replaced deleted legacy exports with `export * from './lib/floor-sync';`                                            |
| [apps/web/package.json](../../apps/web/package.json) & [pnpm-lock.yaml](../../pnpm-lock.yaml) | Removed `@tanstack/react-query` dependency                                                                          |

---

## 4. Explicitly Retained Live Functionality

All live Floor, KDS, and Printing files remain untouched:

- **Floor:** [apps/web/src/app/dashboard/floor/page.tsx](../../apps/web/src/app/dashboard/floor/page.tsx), [apps/web/src/features/floor/lib/floor-sync.ts](../../apps/web/src/features/floor/lib/floor-sync.ts)
- **KDS & KOT Print:** [apps/web/src/app/dashboard/kds/page.tsx](../../apps/web/src/app/dashboard/kds/page.tsx), [apps/web/src/features/kds/components/kds-header.tsx](../../apps/web/src/features/kds/components/kds-header.tsx), [apps/web/src/features/kds/hooks/use-kds-audio.ts](../../apps/web/src/features/kds/hooks/use-kds-audio.ts), [apps/web/src/features/kds/lib/kds-sync.ts](../../apps/web/src/features/kds/lib/kds-sync.ts), [apps/web/src/features/kds/types/kds.types.ts](../../apps/web/src/features/kds/types/kds.types.ts), [apps/web/src/components/kot-print-modal.tsx](../../apps/web/src/components/kot-print-modal.tsx)
- **Layout Providers:** [apps/web/src/providers/sw-provider.tsx](../../apps/web/src/providers/sw-provider.tsx) and `@autonex/ui`'s `ToastProvider`
- **All routes and sidebar items:** Zero routes or sidebar buttons removed in this step.

---

## 5. Verification Checks & Results

Executed after all deletions, import/export edits, and dependency removal:

| Check                | Command                                                                                                                                                        | Exit Code | Result Summary                                                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web Typecheck        | `pnpm --filter @autonex/web typecheck`                                                                                                                         | `0`       | Passed (`tsc --noEmit`, zero errors)                                                                                                                    |
| Web Lint             | `pnpm --filter @autonex/web lint`                                                                                                                              | `0`       | Passed with 0 errors (44 pre-existing `no-explicit-any` warnings in untouched `multistore`, `printers`, `hardware`, `offline`, `sw-provider.tsx` files) |
| Web Production Build | `pnpm --filter @autonex/web build`                                                                                                                             | `0`       | `next build` compiled all 40 routes cleanly in production mode                                                                                          |
| Workspace Typecheck  | `pnpm typecheck`                                                                                                                                               | `0`       | `16 successful, 16 total` packages/tasks (with `@autonex/web:typecheck` cache miss executed fresh)                                                      |
| Prettier Formatting  | `pnpm exec prettier --check "apps/web/src/app/layout.tsx" "apps/web/src/features/kds/index.ts" "apps/web/src/features/floor/index.ts" "apps/web/package.json"` | `0`       | All matched files pass Prettier formatting                                                                                                              |

---

_Step 1 complete. Stopped before Step 2 as instructed._
