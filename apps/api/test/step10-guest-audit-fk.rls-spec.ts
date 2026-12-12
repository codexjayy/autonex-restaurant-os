import { createHash, randomUUID } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { BillingService } from '../src/modules/billing/billing.service';
import { SessionsService } from '../src/modules/sessions/sessions.service';
import type { PrismaService } from '../src/common/prisma/prisma.service';
import type { TablesService } from '../src/modules/tables/tables.service';
import type { TenantContextService } from '../src/common/context/tenant-context.service';

const sha256Hex = (input: string) => createHash('sha256').update(input).digest('hex');

const adminUrl = process.env.DATABASE_ADMIN_URL;
const appUrl = process.env.DATABASE_URL;
const describeRls = adminUrl && appUrl ? describe : describe.skip;

describeRls(
  'Step 10 Task 4 — Guest QR Request Bill & Checkout Audit FK Integrity (Live PG)',
  () => {
    const adminDb = new PrismaClient({ datasources: { db: { url: adminUrl } } });
    const appDb = new PrismaClient({ datasources: { db: { url: appUrl } } });

    const tenantId = randomUUID();
    const outletId = randomUUID();
    const tableAId = randomUUID();
    const tableBId = randomUUID();
    const sessionAId = randomUUID();
    const sessionBId = randomUUID();
    const guestAId = randomUUID();
    const guestBId = randomUUID();
    const rawGuestTokenA = `guest_token_a_${randomUUID().replace(/-/g, '')}`;
    const rawGuestTokenB = `guest_token_b_${randomUUID().replace(/-/g, '')}`;
    const qrTokenA = `qr_tok_a_${randomUUID().replace(/-/g, '')}`;
    const qrTokenB = `qr_tok_b_${randomUUID().replace(/-/g, '')}`;

    const runInTenantTx = async <T>(
      fn: (tx: PrismaClient) => Promise<T>,
      tId: string,
    ): Promise<T> => {
      return appDb.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tId}, true)`;
        return fn(tx as unknown as PrismaClient);
      });
    };

    const prismaAdapter = { runInTenantTx } as unknown as PrismaService;
    const tenantContext = {
      get: () => ({ ipAddress: '127.0.0.1' }),
    } as unknown as TenantContextService;
    const tablesServiceMock = {
      verifyQrTokenAndGetTable: jest.fn(async (rawToken: string) => {
        if (rawToken === qrTokenA) {
          return { tenant_id: tenantId, outlet_id: outletId, table_id: tableAId };
        }
        if (rawToken === qrTokenB) {
          return { tenant_id: tenantId, outlet_id: outletId, table_id: tableBId };
        }
        throw new Error('Unknown QR token');
      }),
    } as unknown as TablesService;

    const billingService = new BillingService(
      prismaAdapter,
      tenantContext,
      tablesServiceMock,
      {} as never,
    );
    const sessionsService = new SessionsService(prismaAdapter, tenantContext, tablesServiceMock);

    beforeAll(async () => {
      await adminDb.$connect();
      await appDb.$connect();

      await adminDb.tenant.create({
        data: {
          id: tenantId,
          name: 'Step10 Guest Audit Tenant',
          slug: `step10-audit-${tenantId.slice(0, 8)}`,
          status: 'ACTIVE',
        },
      });
      await adminDb.outlet.create({
        data: {
          id: outletId,
          tenantId,
          name: 'Main Outlet',
          contactPhone: '+919999999910',
          gstRateBps: 500,
        },
      });
      await adminDb.restaurantTable.createMany({
        data: [
          {
            id: tableAId,
            tenantId,
            outletId,
            tableNumber: 'T10A',
            capacity: 4,
            status: 'OCCUPIED',
          },
          {
            id: tableBId,
            tenantId,
            outletId,
            tableNumber: 'T10B',
            capacity: 4,
            status: 'OCCUPIED',
          },
        ],
      });
      await adminDb.diningSession.createMany({
        data: [
          {
            id: sessionAId,
            tenantId,
            outletId,
            tableId: tableAId,
            status: 'ACTIVE',
            joinCode: '1111',
          },
          {
            id: sessionBId,
            tenantId,
            outletId,
            tableId: tableBId,
            status: 'ACTIVE',
            joinCode: '2222',
          },
        ],
      });
      await adminDb.sessionGuest.createMany({
        data: [
          {
            id: guestAId,
            tenantId,
            sessionId: sessionAId,
            displayLabel: 'Table A Guest',
            guestTokenHash: sha256Hex(rawGuestTokenA),
            status: 'APPROVED',
          },
          {
            id: guestBId,
            tenantId,
            sessionId: sessionBId,
            displayLabel: 'Table B Guest',
            guestTokenHash: sha256Hex(rawGuestTokenB),
            status: 'APPROVED',
          },
        ],
      });
      const categoryId = randomUUID();
      const menuItemId = randomUUID();
      await adminDb.category.create({
        data: { id: categoryId, tenantId, outletId, name: 'South Indian' },
      });
      await adminDb.menuItem.create({
        data: {
          id: menuItemId,
          tenantId,
          outletId,
          categoryId,
          name: 'Masala Dosa',
          basePricePaise: 15000,
          dietaryType: 'VEG',
        },
      });
      const orderAId = randomUUID();
      await adminDb.order.create({
        data: {
          id: orderAId,
          tenantId,
          outletId,
          sessionId: sessionAId,
          kotNumber: 101,
          roundNumber: 1,
          source: 'CUSTOMER_QR',
          kitchenStatus: 'SERVED',
          subtotalPaise: 30000,
          idempotencyKey: `step10-ord-${orderAId}`,
          items: {
            create: {
              tenantId,
              menuItemId,
              itemNameSnapshot: 'Masala Dosa',
              dietaryTypeSnapshot: 'VEG',
              kitchenStationSnapshot: 'MAIN_KITCHEN',
              basePricePaiseSnapshot: 15000,
              unitPricePaise: 15000,
              quantity: 2,
              lineTotalPaise: 30000,
              status: 'ACTIVE',
            },
          },
        },
      });
    });

    afterAll(async () => {
      await adminDb.auditLog.deleteMany({ where: { tenantId } });
      await adminDb.outboxEvent.deleteMany({ where: { tenantId } });
      await adminDb.billLine.deleteMany({ where: { tenantId } });
      await adminDb.bill.deleteMany({ where: { tenantId } });
      await adminDb.orderItem.deleteMany({ where: { tenantId } });
      await adminDb.order.deleteMany({ where: { tenantId } });
      await adminDb.menuItem.deleteMany({ where: { tenantId } });
      await adminDb.category.deleteMany({ where: { tenantId } });
      await adminDb.sessionGuest.deleteMany({ where: { tenantId } });
      await adminDb.diningSession.deleteMany({ where: { tenantId } });
      await adminDb.restaurantTable.deleteMany({ where: { tenantId } });
      await adminDb.outlet.deleteMany({ where: { tenantId } });
      await adminDb.tenant.deleteMany({ where: { id: tenantId } });
      await adminDb.$disconnect();
      await appDb.$disconnect();
    });

    it('persists real PostgreSQL AuditLog with actorUserId=null and guestId metadata on guest bill generation and checkout lock', async () => {
      const lockRes = await sessionsService.lockSessionForCheckoutCustomer(
        qrTokenA,
        rawGuestTokenA,
      );
      expect(lockRes.status).toBe('BILL_REQUESTED');

      const billRes = await billingService.generateOrGetCustomerBill(qrTokenA, rawGuestTokenA);
      expect(billRes.bill.sessionId).toBe(sessionAId);
      expect(billRes.bill.totalPaise).toBeGreaterThan(0);

      const logs = await adminDb.auditLog.findMany({
        where: { tenantId, action: { in: ['SESSION_CHECKOUT_LOCKED', 'BILL_GENERATED'] } },
        orderBy: { createdAt: 'asc' },
      });
      expect(logs).toHaveLength(2);
      for (const log of logs) {
        expect(log.actorUserId).toBeNull();
        expect(log.actorRole).toBe('GUEST');
        const after = log.afterJson as Record<string, unknown>;
        expect(after.guestId).toBe(guestAId);
        expect(after.guestName).toBe('Table A Guest');
      }
    });

    it('blocks Table B guest token from generating or viewing Table A bill or locking Table A session', async () => {
      await expect(
        billingService.generateOrGetCustomerBill(qrTokenA, rawGuestTokenB),
      ).rejects.toThrow(/approved table guests/i);

      await expect(billingService.getCustomerBill(qrTokenA, rawGuestTokenB)).rejects.toThrow(
        /approved table guests/i,
      );

      await expect(
        sessionsService.lockSessionForCheckoutCustomer(qrTokenA, rawGuestTokenB),
      ).rejects.toThrow(/approved table guests/i);
    });
  },
);
