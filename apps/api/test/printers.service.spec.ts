/* eslint-disable @typescript-eslint/no-explicit-any */
import { NotFoundException } from '@nestjs/common';
import { StaffRole, TenantStatus } from '@autonex/shared';
import { PrintersService } from '../src/modules/printers/printers.service';

describe('Printers & Hardware Service (Phase 3)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const otherTenantId = '99999999-9999-4999-8999-999999999999';
  const outletId = '22222222-2222-4222-8222-222222222222';

  const managerPrincipal = {
    userId: 'u-manager-1',
    membershipId: 'm-manager-1',
    tenantId,
    outletId,
    role: StaffRole.MANAGER,
    tenantStatus: TenantStatus.ACTIVE,
    isSuperAdmin: false,
  };

  let printersService: PrintersService;
  let mockPrisma: any;
  let inMemoryPrinters: any[];
  let inMemoryAuditLogs: any[];

  beforeEach(() => {
    inMemoryPrinters = [
      {
        id: 'p-1',
        tenantId,
        outletId,
        name: 'Main Kitchen Thermal 80mm',
        connectionType: 'NETWORK',
        ipAddress: '192.168.1.201',
        port: 9100,
        paperWidth: 'WIDTH_80MM',
        station: 'MAIN_KITCHEN',
        isDefaultReceipt: false,
        isDefaultKot: true,
        isActive: true,
        outlet: { name: 'ORDINO Connaught Place' },
        tenant: { name: 'ORDINO Hospitality' },
      },
      {
        id: 'p-2',
        tenantId,
        outletId,
        name: 'Cashier Thermal Receipt 80mm',
        connectionType: 'USB',
        paperWidth: 'WIDTH_80MM',
        station: 'BILLING',
        isDefaultReceipt: true,
        isDefaultKot: false,
        isActive: true,
        outlet: { name: 'ORDINO Connaught Place' },
        tenant: { name: 'ORDINO Hospitality' },
      },
    ];

    inMemoryAuditLogs = [];

    const mockTx = {
      printerDevice: {
        findMany: jest.fn().mockImplementation(async (args: any) => {
          const filtered = inMemoryPrinters.filter(
            (p) => p.tenantId === args.where.tenantId && p.outletId === args.where.outletId,
          );
          if (args.orderBy) {
            return [...filtered].sort((a, b) => {
              if (a.isDefaultReceipt !== b.isDefaultReceipt) return a.isDefaultReceipt ? -1 : 1;
              if (a.isDefaultKot !== b.isDefaultKot) return a.isDefaultKot ? -1 : 1;
              return a.name.localeCompare(b.name);
            });
          }
          return filtered;
        }),
        findFirst: jest.fn().mockImplementation(async (args: any) => {
          return (
            inMemoryPrinters.find(
              (p) => p.id === args.where.id && p.tenantId === args.where.tenantId,
            ) || null
          );
        }),
        create: jest.fn().mockImplementation(async (args: any) => {
          const newPrinter = { id: `p-${Date.now()}`, ...args.data };
          inMemoryPrinters.push(newPrinter);
          return newPrinter;
        }),
        update: jest.fn().mockImplementation(async (args: any) => {
          const idx = inMemoryPrinters.findIndex((p) => p.id === args.where.id);
          if (idx !== -1) {
            inMemoryPrinters[idx] = { ...inMemoryPrinters[idx], ...args.data };
            return inMemoryPrinters[idx];
          }
          return null;
        }),
        updateMany: jest.fn().mockImplementation(async (args: any) => {
          let count = 0;
          for (const p of inMemoryPrinters) {
            if (p.tenantId === args.where.tenantId && p.outletId === args.where.outletId) {
              if (args.where.isDefaultReceipt && p.isDefaultReceipt) {
                p.isDefaultReceipt = args.data.isDefaultReceipt;
                count++;
              }
              if (args.where.isDefaultKot && p.isDefaultKot) {
                p.isDefaultKot = args.data.isDefaultKot;
                count++;
              }
            }
          }
          return { count };
        }),
        delete: jest.fn().mockImplementation(async (args: any) => {
          inMemoryPrinters = inMemoryPrinters.filter((p) => p.id !== args.where.id);
          return { id: args.where.id };
        }),
      },
      auditLog: {
        create: jest.fn().mockImplementation(async (args: any) => {
          inMemoryAuditLogs.push(args.data);
          return args.data;
        }),
      },
    };

    mockPrisma = {
      runInTenantTx: jest.fn().mockImplementation(async (fn: any, _tenantId?: string) => {
        return fn(mockTx);
      }),
    };

    printersService = new PrintersService(mockPrisma as any);
  });

  it('lists registered printers scoped strictly to tenant and outlet', async () => {
    const list = await printersService.listPrinters(managerPrincipal as any, { outletId });
    expect(list).toHaveLength(2);
    expect(list[0].name).toBe('Cashier Thermal Receipt 80mm');
  });

  it('creates new network printer and enforces default unsetting', async () => {
    const created = await printersService.createPrinter(managerPrincipal as any, {
      outletId,
      name: 'Bar Printer 58mm',
      connectionType: 'NETWORK' as any,
      ipAddress: '192.168.1.205',
      port: 9100,
      paperWidth: 'WIDTH_58MM' as any,
      station: 'BAR' as any,
      isDefaultReceipt: true, // Should unset p-2
    });

    expect(created.name).toBe('Bar Printer 58mm');
    expect(created.isDefaultReceipt).toBe(true);

    const oldReceiptPrinter = inMemoryPrinters.find((p) => p.id === 'p-2');
    expect(oldReceiptPrinter.isDefaultReceipt).toBe(false);
  });

  it('generates thermal ESC/POS test print payload with valid base64 stream', async () => {
    const testPrint = await printersService.generateTestPrint(managerPrincipal as any, 'p-1');
    expect(testPrint.printerName).toBe('Main Kitchen Thermal 80mm');
    expect(testPrint.byteLength).toBeGreaterThan(50);
    expect(testPrint.base64Payload).toBeDefined();

    // Verify buffer decodes and contains expected ESC/POS diagnostic headers
    const rawBuffer = Buffer.from(testPrint.base64Payload, 'base64');
    const text = rawBuffer.toString('latin1');
    expect(text).toContain('ORDINO HARDWARE TEST');
    expect(text).toContain('192.168.1.201');
    expect(text).toContain('HARDWARE TEST PASS');
  });

  it('kicks cash drawer solenoid and records audit log row', async () => {
    const kickResult = await printersService.kickCashDrawer(managerPrincipal as any, {
      outletId,
      reason: 'Change tender adjustment',
    });

    expect(kickResult.success).toBe(true);
    expect(kickResult.action).toBe('DRAWER_KICK_EXECUTED');
    expect(kickResult.commandHex).toContain('1b70'); // ESC p sequence

    // Verify audit log row
    expect(inMemoryAuditLogs).toHaveLength(1);
    expect(inMemoryAuditLogs[0].action).toBe('CASH_DRAWER_KICK_MANUAL');
    expect(inMemoryAuditLogs[0].detailsJson.reason).toBe('Change tender adjustment');
  });

  it('blocks cross-tenant printer access', async () => {
    const otherPrincipal = {
      ...managerPrincipal,
      tenantId: otherTenantId,
    };

    await expect(printersService.getPrinter(otherPrincipal as any, 'p-1')).rejects.toThrow(
      NotFoundException,
    );
  });
});
