# ORDINO — Super Admin Restaurant Cleanup Report

**Date:** 2026-12-13  
**Action Taken:** Non-destructive archival of 82 confirmed automated test/dummy restaurant tenants; preserved 1 primary Demo Restaurant (`Decent`) as the sole active restaurant in Super Admin.  
**Data Deletion:** **ZERO** permanent deletions. All historical orders, bills, payments, subscriptions, users, and audit logs remain intact in PostgreSQL.

---

## 1. Primary Demo Restaurant Preserved (Unchanged)

| Field                       | Value                                                                                                                                                                         |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tenant ID**               | `69af7e31-7e90-46c7-b8a9-78c97e0ebddf`                                                                                                                                        |
| **Restaurant Name**         | Decent                                                                                                                                                                        |
| **Slug**                    | `decent-8512`                                                                                                                                                                 |
| **Status**                  | `ACTIVE`                                                                                                                                                                      |
| **Owner**                   | Rohan Patel (`mrjackk26@gmail.com`)                                                                                                                                           |
| **Subscription**            | Growth (`ACTIVE`)                                                                                                                                                             |
| **Created Date**            | 2026-11-12                                                                                                                                                                    |
| **Preserved Record Counts** | 7 outlets, 91 staff memberships, 124 tables & QR tokens, 58 menu items (12 categories), 174 orders, 80 bills, 86 payment attempts, 24 subscription invoices, 1,451 audit logs |

Tenant ID, Outlet IDs, QR tokens, staff credentials, menu, billing history, and subscription records were **not modified**.

---

## 2. Classification & Safety Audit Summary

- **Total tenants inspected:** **83**
- **Primary Demo Restaurant (kept active):** **1** (`Decent`, `69af7e31-7e90-46c7-b8a9-78c97e0ebddf`)
- **Confirmed automated test/dummy tenants (archived):** **82**
  - **75** tenants with synthetic `@ordino.test` owner emails
  - **4** tenants with synthetic `@example.com` RLS/Step5A test emails
  - **3** unowned timestamped seed/isolation test tenants (`Sagar Ratna Express` x2, `Isolation Dhaba`, 0 orders, 0 bills)
- **Ambiguous / potentially real customer tenants:** **0** (zero non-test-domain owner emails found among the 82 candidates)

---

## 3. Code & Super Admin UI Changes

1. **Archived Tenant Access Enforcement** ([jwt-auth.guard.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/common/guards/jwt-auth.guard.ts)):
   - `JwtAuthGuard` now checks `liveTenant.deletedAt || liveTenant.offboardedAt` and blocks archived tenants with `403 TENANT_SUSPENDED` (`This restaurant account has been archived.`).
   - Archival revoked **230** active refresh tokens and **230** sessions belonging to the 82 archived test tenants.
2. **Super Admin Default Active Listing + Archived View + Restore** ([admin.service.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/admin/admin.service.ts), [admin.controller.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/admin/admin.controller.ts), [subscriptions.service.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/api/src/modules/subscriptions/subscriptions.service.ts)):
   - `GET /api/v1/admin/restaurants` excludes archived tenants (`deletedAt: null, offboardedAt: null`) by default so only `Decent` appears.
   - `GET /api/v1/admin/restaurants?status=ARCHIVED` returns archived tenants for Super Admin audit/recovery.
   - `POST /api/v1/admin/restaurants/:tenantId/restore` (strictly `@Roles(SUPER_ADMIN)` + `@RequirePermissions(ADMIN_PLATFORM)`) restores an archived tenant with full `AuditLog` (`RESTAURANT_RESTORED`).
   - `GET /api/v1/admin/analytics/overview` filters `deletedAt: null, offboardedAt: null` so platform KPI cards reflect active restaurants accurately.
3. **Super Admin UI** ([page.tsx](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/app/super-admin/page.tsx), [api-client.ts](file:///d:/AutoNex%20Restaurant%20OS/apps/web/src/lib/api-client.ts)):
   - Added `Archived` status filter pill and `Restore` action button (visible only in Super Admin `Archived` view).

---

## 4. Verification & Regression Results

| Verification Check                                                    | Result   | Details                                                                                           |
| --------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------- |
| Super Admin `GET /admin/restaurants` (default active view)            | **PASS** | Returns **1** restaurant: `Decent` (`69af7e31-7e90-46c7-b8a9-78c97e0ebddf`)                       |
| Super Admin `GET /admin/restaurants?status=ARCHIVED`                  | **PASS** | Returns all **82** archived test tenants                                                          |
| Super Admin `GET /admin/analytics/overview`                           | **PASS** | Shows **1** active restaurant in platform telemetry                                               |
| Main Demo Restaurant Owner login (`mrjackk26@gmail.com`)              | **PASS** | HTTP 201                                                                                          |
| Main Demo Restaurant Menu, Tables/QR, Floor, KDS, Bills, Subscription | **PASS** | 12 menu categories, 86 tables, Floor 200, KDS 200, 25 bills page, 24 subscription invoices intact |
| Restaurant Owner blocked from `POST /admin/restaurants/:id/restore`   | **PASS** | HTTP 403 Forbidden                                                                                |
| Archived test tenant login blocked                                    | **PASS** | HTTP 401 Unauthorized                                                                             |
| API & Web Typechecks                                                  | **PASS** | 0 errors                                                                                          |
| `admin-phase7.spec.ts` Jest suite                                     | **PASS** | 4/4 tests passed                                                                                  |
| PostgreSQL RLS integration suite (`test:rls`)                         | **PASS** | 5/5 suites, 25/25 tests passed                                                                    |

---

## 5. Complete List of Archived Test Tenants (82 Total)

|   # | Tenant ID                              | Name                              | Slug                                     | Owner Email                          | Created    | Archive Reason                                        |
| --: | -------------------------------------- | --------------------------------- | ---------------------------------------- | ------------------------------------ | ---------- | ----------------------------------------------------- |
|   1 | `a5f3dcfb-4eb3-40b2-b8c8-1475d1419868` | Sagar Ratna Express               | `sagar-ratna-1795014970412`              | None                                 | 2026-11-18 | Unowned timestamped test seed tenant (0 orders/bills) |
|   2 | `094765a8-2363-4067-8dad-80d3f22afa4e` | Sagar Ratna Express               | `sagar-ratna-1795014983621`              | None                                 | 2026-11-18 | Unowned timestamped test seed tenant (0 orders/bills) |
|   3 | `8d0610f6-c28f-4c3d-baed-be9d9c2a198d` | Isolation Dhaba                   | `dhaba-iso-1795098533804`                | None                                 | 2026-11-19 | Unowned timestamped test seed tenant (0 orders/bills) |
|   4 | `32cc5e12-10e4-400c-a7a5-8e470abb1085` | Step6 Kitchen 1795893682438       | `step6-kitchen-1795893682438-885f`       | step6owner_1795893682438@ordino.test | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|   5 | `336394ee-c15a-4498-811a-ed349f14073f` | Step6 Kitchen 1795893722645       | `step6-kitchen-1795893722645-61f9`       | step6owner_1795893722645@ordino.test | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|   6 | `15017433-bda8-4ec2-a6c6-4b4013940052` | Step6 Kitchen 1795893775245       | `step6-kitchen-1795893775245-b5f8`       | step6owner_1795893775245@ordino.test | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|   7 | `964aef73-a09c-4c0b-b2f7-15cbf8d5123a` | Step6 Kitchen 1795893809148       | `step6-kitchen-1795893809148-b15f`       | step6owner_1795893809148@ordino.test | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|   8 | `1f519d1f-70ee-4133-9c2d-170a95af8133` | Step8 Bistro 1795893974696        | `step8-bistro-1795893974696-586a`        | step8owner_1795893974696@ordino.test | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|   9 | `d9ccd5f5-387a-4dc7-908f-bff32b90436a` | P2S2 Cafe 1795895264258           | `p2s2-cafe-1795895264258-87ae`           | p2s2_1795895264258@ordino.test       | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  10 | `587cef23-da32-4223-abd4-c26d8d6397b9` | P2S2 Cafe 1795895336130           | `p2s2-cafe-1795895336130-0161`           | p2s2_1795895336130@ordino.test       | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  11 | `ac2d4a96-3096-44ca-9ea8-b5127d877277` | MenuTenantA 1795895677118         | `menutenanta-1795895677118-6321`         | menu_a_1795895677118@ordino.test     | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  12 | `9af5059d-6bec-435c-a693-a4b94ae0808c` | MenuTenantB 1795895677118         | `menutenantb-1795895677118-8a7c`         | menu_b_1795895677118@ordino.test     | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  13 | `812e1af0-49da-4e9b-be0a-a18aaa0ac209` | MenuTenantA 1795895721841         | `menutenanta-1795895721841-01c0`         | menu_a_1795895721841@ordino.test     | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  14 | `27dccc6e-a496-448a-b07d-4dfa03aa213d` | MenuTenantB 1795895721841         | `menutenantb-1795895721841-f9b5`         | menu_b_1795895721841@ordino.test     | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  15 | `21030afe-9e9e-4b50-851c-3e048777cd64` | MenuTenantA 1795895765058         | `menutenanta-1795895765058-eea8`         | menu_a_1795895765058@ordino.test     | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  16 | `69262353-dae9-4471-9f34-60d8a6ffc9ae` | MenuTenantB 1795895765058         | `menutenantb-1795895765058-1385`         | menu_b_1795895765058@ordino.test     | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  17 | `b2ca7637-1d39-4bca-b71d-15e16d9f5239` | Step4 Bistro 1795896593631        | `step4-bistro-1795896593631-c415`        | step4_1795896593631@ordino.test      | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  18 | `27346faf-c4cf-4a86-82f9-d014e488a133` | Step4 Bistro 1795896740811        | `step4-bistro-1795896740811-d348`        | step4_1795896740811@ordino.test      | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  19 | `299fa597-58ef-4b4a-a901-eefcc6f380ab` | MenuTenantA 1795896754540         | `menutenanta-1795896754540-2b2d`         | menu_a_1795896754540@ordino.test     | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  20 | `390dccce-e375-44d4-84c2-2a4bba0d92ae` | MenuTenantB 1795896754540         | `menutenantb-1795896754540-7068`         | menu_b_1795896754540@ordino.test     | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  21 | `8253ae14-469f-4abe-aa09-beaa040323fc` | Phase3 Step1 Cafe 1795897756317   | `phase3-step1-cafe-1795897756317-21c2`   | p3s1_1795897756317@ordino.test       | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  22 | `de340ac4-4ef5-4fa7-bde0-70f07a122899` | Phase3 Step1 Cafe 1795897791955   | `phase3-step1-cafe-1795897791955-7327`   | p3s1_1795897791955@ordino.test       | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  23 | `3e49aa64-be49-4703-8b09-bb1ff6c40725` | Phase3 Step1 Cafe 1795897816012   | `phase3-step1-cafe-1795897816012-ae26`   | p3s1_1795897816012@ordino.test       | 2026-11-28 | Automated E2E test tenant (`@ordino.test`)            |
|  24 | `4c10a360-4ed3-4eda-8de8-7501432c0f67` | Ordino Step2 Bistro 1795966555663 | `ordino-step2-bistro-1795966555663-d115` | p3s2_1795966555663@ordino.test       | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  25 | `b427141a-3d25-4765-a9ba-bf3879fdd0b3` | Ordino Step2 Bistro 1795966637103 | `ordino-step2-bistro-1795966637103-34c7` | p3s2_1795966637103@ordino.test       | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  26 | `680a62c4-86fa-47ba-982c-59c96060a49d` | Ordino Step3 Bistro 1795967215411 | `ordino-step3-bistro-1795967215411-f927` | p3s3_a_1795967215411@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  27 | `f20b34cb-17e5-4c62-a4e2-2451df1aeff2` | Ordino Step3 Bistro 1795967243159 | `ordino-step3-bistro-1795967243159-db11` | p3s3_a_1795967243159@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  28 | `93ce30b6-23f1-47d1-9ed7-3d0a811ef9dc` | Bistro B 1795967243159            | `bistro-b-1795967243159-b3e8`            | p3s3_b_1795967243159@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  29 | `398f0708-004e-41db-a9b1-83f340fb35fb` | Ordino Step3 Bistro 1795967319280 | `ordino-step3-bistro-1795967319280-1607` | p3s3_a_1795967319280@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  30 | `3c10bbc3-ab29-4b8e-bd4a-f9842ee45c5f` | Bistro B 1795967319280            | `bistro-b-1795967319280-1254`            | p3s3_b_1795967319280@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  31 | `40d446dc-cc38-4bf8-adc8-8bb2c82cbafa` | Ordino Step3 Bistro 1795967395047 | `ordino-step3-bistro-1795967395047-6afc` | p3s3_a_1795967395047@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  32 | `b0a40764-c553-4803-9a79-dee340a35343` | Bistro B 1795967395047            | `bistro-b-1795967395047-4708`            | p3s3_b_1795967395047@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  33 | `173b6108-497c-4f11-a73d-09d3c0a1c13a` | Ordino Step3 Bistro 1795967461203 | `ordino-step3-bistro-1795967461203-90e9` | p3s3_a_1795967461203@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  34 | `9757f230-531c-4eb7-9462-12818db08179` | Bistro B 1795967461203            | `bistro-b-1795967461203-ffe3`            | p3s3_b_1795967461203@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  35 | `81a9b894-bec5-4a84-8eb7-f251c44a229b` | Ordino Step3 Bistro 1795967521200 | `ordino-step3-bistro-1795967521200-607d` | p3s3_a_1795967521200@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  36 | `aeb07e6f-aff2-4021-9ead-ae0a9287ae3b` | Bistro B 1795967521200            | `bistro-b-1795967521200-7480`            | p3s3_b_1795967521200@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  37 | `d83df96d-fa92-4078-9ab5-c471cea464e1` | Ordino Step3 Bistro 1795967594722 | `ordino-step3-bistro-1795967594722-b20f` | p3s3_a_1795967594722@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  38 | `e6bf5b65-055f-4ecd-9dd4-fa1b86fff590` | Bistro B 1795967594722            | `bistro-b-1795967594722-cffc`            | p3s3_b_1795967594722@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  39 | `977fb8c0-ff63-4242-99d8-e0c8d3aeb3ea` | Ordino Step3 Bistro 1795967660702 | `ordino-step3-bistro-1795967660702-525e` | p3s3_a_1795967660702@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  40 | `c595e32c-a342-4000-bbeb-0603e96f507a` | Bistro B 1795967660702            | `bistro-b-1795967660702-db8f`            | p3s3_b_1795967660702@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  41 | `d237c3ed-3095-46de-8da7-74b75b6ec9c8` | Phase3 Step1 Cafe 1795967693075   | `phase3-step1-cafe-1795967693075-f310`   | p3s1_1795967693075@ordino.test       | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  42 | `3fb8bac3-c7f8-4925-bb1a-b7af42694cda` | Ordino Step2 Bistro 1795967696057 | `ordino-step2-bistro-1795967696057-40e8` | p3s2_1795967696057@ordino.test       | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  43 | `2a65ef11-f8ff-41fd-8548-a97c14e54f04` | Ordino KDS Bistro 1795968809624   | `ordino-kds-bistro-1795968809624-3c03`   | p4s2_a_1795968809624@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  44 | `10a651e3-607f-439a-af41-2639061f9203` | Bistro B 1795968809624            | `bistro-b-1795968809624-21fa`            | p4s2_b_1795968809624@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  45 | `83e52b87-cb27-4d73-85ac-f3bdbdd7b27f` | Ordino KDS Bistro 1795968848796   | `ordino-kds-bistro-1795968848796-f578`   | p4s2_a_1795968848796@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  46 | `083dc543-a326-4663-af44-13b1338cc21e` | Bistro B 1795968848796            | `bistro-b-1795968848796-4190`            | p4s2_b_1795968848796@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  47 | `fab99c96-31a0-49b1-b1ab-5f525fff668d` | Ordino Step3 Bistro 1795968938788 | `ordino-step3-bistro-1795968938788-406b` | p3s3_a_1795968938788@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  48 | `64d6f1f8-d178-43fb-a1bd-32a7429ee5d3` | Bistro B 1795968938788            | `bistro-b-1795968938788-cdad`            | p3s3_b_1795968938788@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  49 | `20803251-2529-4518-95f0-145cc768ea0d` | Ordino KDS Bistro 1795969038328   | `ordino-kds-bistro-1795969038328-d322`   | p4s2_a_1795969038328@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  50 | `0275e632-27d8-44d1-82ce-f57379bcb634` | Bistro B 1795969038328            | `bistro-b-1795969038328-786d`            | p4s2_b_1795969038328@ordino.test     | 2026-11-29 | Automated E2E test tenant (`@ordino.test`)            |
|  51 | `df382c6c-4bf4-4542-b294-2b492e8794c5` | Ordino Floor Bistro 1796053122988 | `ordino-floor-bistro-1796053122988-a07a` | p5s2_a_1796053122988@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  52 | `f382aa97-3250-46a1-a91c-c89ffb04392f` | Bistro B 1796053122988            | `bistro-b-1796053122988-2a45`            | p5s2_b_1796053122988@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  53 | `a60d23bd-4bec-4611-a5cb-50ef656d8bce` | Ordino KDS Bistro 1796053324412   | `ordino-kds-bistro-1796053324412-478f`   | p4s2_a_1796053324412@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  54 | `9b26c66d-d50a-4382-a9e3-cbcaebacebd0` | Bistro B 1796053324412            | `bistro-b-1796053324412-b0f8`            | p4s2_b_1796053324412@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  55 | `4bb632da-83b1-43cc-bb03-88da20bc49bd` | Ordino Step3 Bistro 1796053345538 | `ordino-step3-bistro-1796053345538-aa60` | p3s3_a_1796053345538@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  56 | `e6541e7b-12bc-4286-b4b8-36ac3ed274cd` | Bistro B 1796053345538            | `bistro-b-1796053345538-926b`            | p3s3_b_1796053345538@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  57 | `4a10ed91-cb95-4355-91f9-929ba9807db7` | Ordino Step3 Bistro 1796054039781 | `ordino-step3-bistro-1796054039781-87b7` | p5s3_1796054039781@ordino.test       | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  58 | `0ebff536-8a44-4148-b216-5040381bf915` | Ordino Step3 Bistro 1796054118367 | `ordino-step3-bistro-1796054118367-ac22` | p5s3_1796054118367@ordino.test       | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  59 | `a64900a6-0d6a-4be4-96a7-059812813643` | Ordino Step3 Bistro 1796054176286 | `ordino-step3-bistro-1796054176286-7bf3` | p5s3_1796054176286@ordino.test       | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  60 | `d41eba33-70e7-435e-a173-f6d935b5dea2` | Ordino Step3 Bistro 1796054255979 | `ordino-step3-bistro-1796054255979-cbee` | p5s3_1796054255979@ordino.test       | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  61 | `9e7ad634-e471-4276-9c3b-aa1e9e40d5fc` | Ordino Step3 Bistro 1796054313833 | `ordino-step3-bistro-1796054313833-a1ff` | p5s3_1796054313833@ordino.test       | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  62 | `3b998dfb-269f-4fe2-a79b-1ead8f93a12a` | Ordino Step3 Bistro 1796054374950 | `ordino-step3-bistro-1796054374950-5e43` | p5s3_1796054374950@ordino.test       | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  63 | `8069ce61-b2c4-4fab-be45-404038005705` | Ordino Step3 Bistro 1796054455086 | `ordino-step3-bistro-1796054455086-b0a5` | p5s3_1796054455086@ordino.test       | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  64 | `2b6072ad-0a5f-46c5-86de-15d74bccf7d5` | Ordino Floor Bistro 1796054477272 | `ordino-floor-bistro-1796054477272-9eac` | p5s2_a_1796054477272@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  65 | `84243101-d947-4b05-bc6c-13f6d7d8cd79` | Bistro B 1796054477272            | `bistro-b-1796054477272-9e58`            | p5s2_b_1796054477272@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  66 | `286f0bd0-3094-49b8-ac15-c9e3b484e683` | Ordino KDS Bistro 1796054492701   | `ordino-kds-bistro-1796054492701-c964`   | p4s2_a_1796054492701@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  67 | `c900f57e-22d7-4015-8714-046530a8fd72` | Bistro B 1796054492701            | `bistro-b-1796054492701-cca6`            | p4s2_b_1796054492701@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  68 | `48d44c1e-1b4f-435c-9e5d-b20c875096a4` | Ordino Step3 Bistro 1796054516887 | `ordino-step3-bistro-1796054516887-280a` | p3s3_a_1796054516887@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  69 | `c8c6fea7-bdc8-4fc4-bf4e-1dcf2ac1b7b1` | Bistro B 1796054516887            | `bistro-b-1796054516887-03fd`            | p3s3_b_1796054516887@ordino.test     | 2026-11-30 | Automated E2E test tenant (`@ordino.test`)            |
|  70 | `aa95fc55-3e69-433e-b910-feeeec972f46` | Ordino Floor Bistro 1796883312912 | `ordino-floor-bistro-1796883312912-0e19` | p5s2_a_1796883312912@ordino.test     | 2026-12-10 | Automated E2E test tenant (`@ordino.test`)            |
|  71 | `956dedcf-0a20-4653-a7f4-73a392a6a5f8` | Bistro B 1796883312912            | `bistro-b-1796883312912-2bc5`            | p5s2_b_1796883312912@ordino.test     | 2026-12-10 | Automated E2E test tenant (`@ordino.test`)            |
|  72 | `794578ae-a172-4420-886b-d5b3351c2bcf` | Ordino Step3 Bistro 1796883322295 | `ordino-step3-bistro-1796883322295-cc39` | p5s3_1796883322295@ordino.test       | 2026-12-10 | Automated E2E test tenant (`@ordino.test`)            |
|  73 | `dd7aada9-dade-49e9-ae48-6b73102c8add` | Ordino KDS Bistro 1796883369983   | `ordino-kds-bistro-1796883369983-3372`   | p4s2_a_1796883369983@ordino.test     | 2026-12-10 | Automated E2E test tenant (`@ordino.test`)            |
|  74 | `f43e2df7-d423-4ad6-b3dd-f408e33c19ef` | Bistro B 1796883369983            | `bistro-b-1796883369983-588b`            | p4s2_b_1796883369983@ordino.test     | 2026-12-10 | Automated E2E test tenant (`@ordino.test`)            |
|  75 | `4e721544-aa7e-457a-b15b-fc1a5394a0c3` | Ordino Step3 Bistro 1796883394084 | `ordino-step3-bistro-1796883394084-125c` | p3s3_a_1796883394084@ordino.test     | 2026-12-10 | Automated E2E test tenant (`@ordino.test`)            |
|  76 | `7ab66b0c-e02d-4767-adef-884aa26b546e` | Bistro B 1796883394084            | `bistro-b-1796883394084-ab46`            | p3s3_b_1796883394084@ordino.test     | 2026-12-10 | Automated E2E test tenant (`@ordino.test`)            |
|  77 | `10f9fa86-f076-4c4b-b3e1-068c384ad011` | Ordino Step2 Bistro 1796883427603 | `ordino-step2-bistro-1796883427603-acef` | p3s2_1796883427603@ordino.test       | 2026-12-10 | Automated E2E test tenant (`@ordino.test`)            |
|  78 | `fea4cb90-db49-4756-8d39-6f3c3e91bf00` | Step5A Tenant B                   | `s5a-b-fea4cb`                           | s5a-b-fea4cb@example.com             | 2026-12-10 | Automated RLS/Step5A test tenant (`@example.com`)     |
|  79 | `06a7967f-0293-4066-826a-0d3a6b34f6cb` | Step5A Tenant A                   | `s5a-a-06a796`                           | s5a-a-06a796@example.com             | 2026-12-10 | Automated RLS/Step5A test tenant (`@example.com`)     |
|  80 | `ac3c9e00-bcb3-403e-acdf-f11fb8e0b86f` | Step5A Tenant A                   | `s5a-a-ac3c9e`                           | s5a-a-ac3c9e@example.com             | 2026-12-11 | Automated RLS/Step5A test tenant (`@example.com`)     |
|  81 | `5de0c27b-c54f-420e-b4bb-0a08ccfe7259` | Step5A Tenant B                   | `s5a-b-5de0c2`                           | s5a-b-5de0c2@example.com             | 2026-12-11 | Automated RLS/Step5A test tenant (`@example.com`)     |
|  82 | `c2604afa-d163-44b9-9413-3e5e797d272a` | KbdPay Test 1797091448259         | `kbdpay-test-1797091448259-1d1f`         | paykbd_1797091448259@ordino.test     | 2026-12-12 | Automated E2E test tenant (`@ordino.test`)            |
