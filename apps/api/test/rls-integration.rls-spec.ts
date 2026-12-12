import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ForbiddenException } from '@nestjs/common';
import { createTenantScopedExtension } from '../src/common/prisma/prisma.service';

describe('PostgreSQL Live RLS Cross-Tenant Isolation', () => {
  const adminDb = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_MIGRATION_URL } },
  });
  const appDb = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL } },
  });

  const tenantAId = randomUUID();
  const tenantBId = randomUUID();
  const outletAId = randomUUID();
  const outletBId = randomUUID();

  beforeAll(async () => {
    await adminDb.$connect();
    await appDb.$connect();

    await adminDb.tenant.createMany({
      data: [
        {
          id: tenantAId,
          name: 'RLS Tenant A',
          slug: `rls-a-${tenantAId.slice(0, 6)}`,
          status: 'ACTIVE',
        },
        {
          id: tenantBId,
          name: 'RLS Tenant B',
          slug: `rls-b-${tenantBId.slice(0, 6)}`,
          status: 'ACTIVE',
        },
      ],
    });
    await adminDb.outlet.createMany({
      data: [
        { id: outletAId, tenantId: tenantAId, name: 'Outlet A', contactPhone: '+919900000001' },
        { id: outletBId, tenantId: tenantBId, name: 'Outlet B', contactPhone: '+919900000002' },
      ],
    });
  });

  afterAll(async () => {
    await adminDb.outlet.deleteMany({ where: { id: { in: [outletAId, outletBId] } } });
    await adminDb.tenant.deleteMany({ where: { id: { in: [tenantAId, tenantBId] } } });
    await adminDb.$disconnect();
    await appDb.$disconnect();
  });

  it('verifies autonex_app role is non-superuser and does not have BYPASSRLS', async () => {
    const roles = await adminDb.$queryRaw<Array<{ rolsuper: boolean; rolbypassrls: boolean }>>`
      SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'autonex_app'
    `;
    expect(roles).toHaveLength(1);
    expect(roles[0]?.rolsuper).toBe(false);
    expect(roles[0]?.rolbypassrls).toBe(false);
  });

  it('returns 0 rows for autonex_app when app.current_tenant_id is not set', async () => {
    const rows = await appDb.outlet.findMany();
    expect(rows).toHaveLength(0);
  });

  it('isolates Tenant A and Tenant B rows strictly via SET LOCAL under RLS', async () => {
    const visibleToA = await appDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
      return tx.outlet.findMany();
    });

    expect(visibleToA).toHaveLength(1);
    expect(visibleToA[0]?.id).toBe(outletAId);

    const crossRead = await appDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
      return tx.outlet.findMany({ where: { tenantId: tenantBId } });
    });
    expect(crossRead).toHaveLength(0);
  });

  it('blocks autonex_app from inserting a row for Tenant B while scoped to Tenant A', async () => {
    await expect(
      appDb.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
        return tx.outlet.create({
          data: {
            tenantId: tenantBId,
            name: 'Injected Outlet',
            contactPhone: '+919900000099',
          },
        });
      }),
    ).rejects.toThrow();
  });

  it('prevents cross-tenant reads on Milestone 1 tables (tenant_settings, outlet_settings, invitations, sessions)', async () => {
    const crossReads = await appDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
      const [ts, os, inv, sess] = await Promise.all([
        tx.tenantSettings.findMany({ where: { tenantId: tenantBId } }),
        tx.outletSettings.findMany({ where: { tenantId: tenantBId } }),
        tx.invitation.findMany({ where: { tenantId: tenantBId } }),
        tx.session.findMany({ where: { tenantId: tenantBId } }),
      ]);
      return { ts, os, inv, sess };
    });

    expect(crossReads.ts).toHaveLength(0);
    expect(crossReads.os).toHaveLength(0);
    expect(crossReads.inv).toHaveLength(0);
    expect(crossReads.sess).toHaveLength(0);
  });

  it('prevents cross-tenant reads on V1 financial/order tables under RLS and confirms Wave 1 tables are dropped', async () => {
    const crossReads = await appDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
      const [bills, payments, sessions, orders] = await Promise.all([
        tx.bill.findMany({ where: { tenantId: tenantBId } }),
        tx.paymentAttempt.findMany({ where: { tenantId: tenantBId } }),
        tx.diningSession.findMany({ where: { tenantId: tenantBId } }),
        tx.order.findMany({ where: { tenantId: tenantBId } }),
      ]);
      return { bills, payments, sessions, orders };
    });

    expect(crossReads.bills).toHaveLength(0);
    expect(crossReads.payments).toHaveLength(0);
    expect(crossReads.sessions).toHaveLength(0);
    expect(crossReads.orders).toHaveLength(0);

    const droppedCheck = await adminDb.$queryRaw<Array<{ relname: string }>>`
      SELECT relname FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname IN ('central_kitchen_indents', 'production_batches', 'outlet_menu_overrides', 'franchise_settlements')
    `;
    expect(droppedCheck).toHaveLength(0);
  });

  it('enforces PostgreSQL RLS isolation on Phase 2 Menu & Table/QR tables and resolve_qr_token_hash', async () => {
    const categoryBId = randomUUID();
    const itemBId = randomUUID();
    const groupBId = randomUUID();
    const optionBId = randomUUID();
    const tableBId = randomUUID();
    const qrTokenBHash = `rls_qr_hash_${tenantBId.slice(0, 8)}`;

    await adminDb.category.create({
      data: {
        id: categoryBId,
        tenantId: tenantBId,
        outletId: outletBId,
        name: 'RLS B Category',
      },
    });
    await adminDb.menuItem.create({
      data: {
        id: itemBId,
        tenantId: tenantBId,
        outletId: outletBId,
        categoryId: categoryBId,
        name: 'RLS B Paneer',
        basePricePaise: 25000,
      },
    });
    await adminDb.modifierGroup.create({
      data: {
        id: groupBId,
        tenantId: tenantBId,
        menuItemId: itemBId,
        name: 'Portion',
      },
    });
    await adminDb.modifierOption.create({
      data: {
        id: optionBId,
        tenantId: tenantBId,
        modifierGroupId: groupBId,
        name: 'Full',
        priceDeltaPaise: 10000,
      },
    });
    await adminDb.restaurantTable.create({
      data: {
        id: tableBId,
        tenantId: tenantBId,
        outletId: outletBId,
        tableNumber: 'RLS-T1',
      },
    });
    await adminDb.tableQrToken.create({
      data: {
        tenantId: tenantBId,
        outletId: outletBId,
        tableId: tableBId,
        tokenHash: qrTokenBHash,
        tokenEnc: 'enc-dummy',
        qrVersion: 1,
        isActive: true,
      },
    });

    try {
      const crossReads = await appDb.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
        const [cats, items, groups, options, tables, qrs] = await Promise.all([
          tx.category.findMany({ where: { tenantId: tenantBId } }),
          tx.menuItem.findMany({ where: { tenantId: tenantBId } }),
          tx.modifierGroup.findMany({ where: { tenantId: tenantBId } }),
          tx.modifierOption.findMany({ where: { tenantId: tenantBId } }),
          tx.restaurantTable.findMany({ where: { tenantId: tenantBId } }),
          tx.tableQrToken.findMany({ where: { tenantId: tenantBId } }),
        ]);
        return { cats, items, groups, options, tables, qrs };
      });

      expect(crossReads.cats).toHaveLength(0);
      expect(crossReads.items).toHaveLength(0);
      expect(crossReads.groups).toHaveLength(0);
      expect(crossReads.options).toHaveLength(0);
      expect(crossReads.tables).toHaveLength(0);
      expect(crossReads.qrs).toHaveLength(0);

      // Tenant A cannot insert a table or menu item into Tenant B under RLS
      await expect(
        appDb.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
          return tx.restaurantTable.create({
            data: {
              tenantId: tenantBId,
              outletId: outletBId,
              tableNumber: 'RLS-INJECT',
            },
          });
        }),
      ).rejects.toThrow();

      // SECURITY DEFINER resolve_qr_token_hash resolves active token and rejects revoked token
      const resolved = await appDb.$queryRaw<
        Array<{ tenant_id: string; outlet_id: string; table_id: string }>
      >`SELECT tenant_id, outlet_id, table_id FROM resolve_qr_token_hash(${qrTokenBHash})`;
      expect(resolved).toHaveLength(1);
      expect(resolved[0]?.tenant_id).toBe(tenantBId);
      expect(resolved[0]?.table_id).toBe(tableBId);

      await adminDb.tableQrToken.update({
        where: { tokenHash: qrTokenBHash },
        data: { isActive: false, revokedAt: new Date() },
      });

      const resolvedRevoked = await appDb.$queryRaw<
        Array<{ tenant_id: string }>
      >`SELECT tenant_id FROM resolve_qr_token_hash(${qrTokenBHash})`;
      expect(resolvedRevoked).toHaveLength(0);
    } finally {
      await adminDb.tableQrToken.deleteMany({ where: { tableId: tableBId } });
      await adminDb.restaurantTable.deleteMany({ where: { id: tableBId } });
      await adminDb.modifierOption.deleteMany({ where: { id: optionBId } });
      await adminDb.modifierGroup.deleteMany({ where: { id: groupBId } });
      await adminDb.menuItem.deleteMany({ where: { id: itemBId } });
      await adminDb.category.deleteMany({ where: { id: categoryBId } });
    }
  });

  it('enforces PostgreSQL RLS isolation on Phase 3 ordering tables (dining_sessions, session_guests, orders, order_items) and tenant-scoped idempotency', async () => {
    const catBId = randomUUID();
    const itemBId = randomUUID();
    const tableBId = randomUUID();
    const sessionBId = randomUUID();
    const guestBId = randomUUID();
    const orderBId = randomUUID();
    const orderItemBId = randomUUID();

    const catAId = randomUUID();
    const itemAId = randomUUID();
    const tableAId = randomUUID();
    const sharedIdemKey = `rls-shared-idem-${randomUUID().slice(0, 8)}`;

    await adminDb.category.createMany({
      data: [
        { id: catAId, tenantId: tenantAId, outletId: outletAId, name: 'RLS A Cat' },
        { id: catBId, tenantId: tenantBId, outletId: outletBId, name: 'RLS B Cat' },
      ],
    });
    await adminDb.menuItem.createMany({
      data: [
        {
          id: itemAId,
          tenantId: tenantAId,
          outletId: outletAId,
          categoryId: catAId,
          name: 'RLS A Dish',
          basePricePaise: 18000,
        },
        {
          id: itemBId,
          tenantId: tenantBId,
          outletId: outletBId,
          categoryId: catBId,
          name: 'RLS B Dish',
          basePricePaise: 22000,
        },
      ],
    });
    await adminDb.restaurantTable.createMany({
      data: [
        { id: tableAId, tenantId: tenantAId, outletId: outletAId, tableNumber: 'RLS-A1' },
        { id: tableBId, tenantId: tenantBId, outletId: outletBId, tableNumber: 'RLS-B1' },
      ],
    });
    await adminDb.diningSession.create({
      data: {
        id: sessionBId,
        tenantId: tenantBId,
        outletId: outletBId,
        tableId: tableBId,
        status: 'ACTIVE',
      },
    });
    await adminDb.sessionGuest.create({
      data: {
        id: guestBId,
        tenantId: tenantBId,
        sessionId: sessionBId,
        guestTokenHash: `rls-guest-${tenantBId.slice(0, 8)}`,
        displayLabel: 'Guest B',
        status: 'APPROVED',
      },
    });
    await adminDb.order.create({
      data: {
        id: orderBId,
        tenantId: tenantBId,
        outletId: outletBId,
        sessionId: sessionBId,
        guestId: guestBId,
        roundNumber: 1,
        kotNumber: 1,
        source: 'CUSTOMER_QR',
        idempotencyKey: sharedIdemKey,
        subtotalPaise: 22000,
      },
    });
    await adminDb.orderItem.create({
      data: {
        id: orderItemBId,
        tenantId: tenantBId,
        orderId: orderBId,
        menuItemId: itemBId,
        itemNameSnapshot: 'RLS B Dish',
        dietaryTypeSnapshot: 'VEG',
        basePricePaiseSnapshot: 22000,
        unitPricePaise: 22000,
        quantity: 1,
        lineTotalPaise: 22000,
      },
    });

    try {
      // 1. Tenant A context under autonex_app sees 0 rows across Tenant B ordering tables
      const crossReads = await appDb.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
        const [sessions, guests, orders, orderItems] = await Promise.all([
          tx.diningSession.findMany({ where: { id: sessionBId } }),
          tx.sessionGuest.findMany({ where: { id: guestBId } }),
          tx.order.findMany({ where: { id: orderBId } }),
          tx.orderItem.findMany({ where: { id: orderItemBId } }),
        ]);
        return { sessions, guests, orders, orderItems };
      });
      expect(crossReads.sessions).toHaveLength(0);
      expect(crossReads.guests).toHaveLength(0);
      expect(crossReads.orders).toHaveLength(0);
      expect(crossReads.orderItems).toHaveLength(0);

      // 2. Tenant A cannot mutate Tenant B diningSession or insert into Tenant B orders
      const updateAttempt = await appDb.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
        return tx.diningSession.updateMany({
          where: { id: sessionBId },
          data: { status: 'CLOSED' },
        });
      });
      expect(updateAttempt.count).toBe(0);

      await expect(
        appDb.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
          return tx.order.create({
            data: {
              tenantId: tenantBId,
              outletId: outletBId,
              sessionId: sessionBId,
              kotNumber: 2,
              source: 'CUSTOMER_QR',
              idempotencyKey: 'rls-cross-tenant-inject',
              subtotalPaise: 1000,
            },
          });
        }),
      ).rejects.toThrow();

      // 3. Tenant A can create its own session, guest, order, and order_item using the same client idempotencyKey
      const createdInA = await appDb.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
        const sessionA = await tx.diningSession.create({
          data: {
            tenantId: tenantAId,
            outletId: outletAId,
            tableId: tableAId,
            status: 'ACTIVE',
          },
        });
        const orderA = await tx.order.create({
          data: {
            tenantId: tenantAId,
            outletId: outletAId,
            sessionId: sessionA.id,
            roundNumber: 1,
            kotNumber: 1,
            source: 'CUSTOMER_QR',
            idempotencyKey: sharedIdemKey,
            subtotalPaise: 18000,
            items: {
              create: {
                tenantId: tenantAId,
                menuItemId: itemAId,
                itemNameSnapshot: 'RLS A Dish',
                dietaryTypeSnapshot: 'VEG',
                basePricePaiseSnapshot: 18000,
                unitPricePaise: 18000,
                quantity: 1,
                lineTotalPaise: 18000,
              },
            },
          },
          include: { items: true },
        });
        return { sessionA, orderA };
      });
      expect(createdInA.orderA.tenantId).toBe(tenantAId);
      expect(createdInA.orderA.items).toHaveLength(1);
    } finally {
      await adminDb.orderItem.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
      await adminDb.order.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
      await adminDb.sessionGuest.deleteMany({
        where: { tenantId: { in: [tenantAId, tenantBId] } },
      });
      await adminDb.diningSession.deleteMany({
        where: { tenantId: { in: [tenantAId, tenantBId] } },
      });
      await adminDb.restaurantTable.deleteMany({
        where: { id: { in: [tableAId, tableBId] } },
      });
      await adminDb.menuItem.deleteMany({ where: { id: { in: [itemAId, itemBId] } } });
      await adminDb.category.deleteMany({ where: { id: { in: [catAId, catBId] } } });
    }
  });

  it('enforces Layer 1 extension and Layer 2 PostgreSQL RLS together via client.$extends().$transaction()', async () => {
    const scopedClient = appDb.$extends(createTenantScopedExtension(tenantAId));

    const visibleToA = await scopedClient.$transaction(async (scopedTx) => {
      await scopedTx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
      return scopedTx.outlet.findMany();
    });

    expect(visibleToA).toHaveLength(1);
    expect(visibleToA[0]?.id).toBe(outletAId);

    await expect(
      scopedClient.$transaction(async (scopedTx) => {
        await scopedTx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true)`;
        return scopedTx.outlet.findMany({ where: { tenantId: tenantBId } });
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
