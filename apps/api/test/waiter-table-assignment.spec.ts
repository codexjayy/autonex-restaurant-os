import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StaffRole, TableStatus, TenantStatus } from '@autonex/shared';
import { TenantContextService } from '../src/common/context/tenant-context.service';
import { AuthenticatedPrincipal } from '../src/common/decorators/current-user.decorator';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { QrPdfService } from '../src/modules/tables/qr-pdf.service';
import { TablesService } from '../src/modules/tables/tables.service';

describe('Waiter & Staff Mobile Table Assignment', () => {
  const tenantId = '22222222-2222-4222-8222-222222222222';
  const outletId = '33333333-3333-4333-8333-333333333333';
  const waiter1MembershipId = 'mem-waiter-1';
  const waiter2MembershipId = 'mem-waiter-2';

  const waiterPrincipal: AuthenticatedPrincipal = {
    userId: 'user-waiter-1',
    membershipId: waiter1MembershipId,
    tenantId,
    outletId,
    role: StaffRole.WAITER,
    isSuperAdmin: false,
    tenantStatus: TenantStatus.ACTIVE,
  };

  const managerPrincipal: AuthenticatedPrincipal = {
    userId: 'user-manager-1',
    membershipId: 'mem-manager-1',
    tenantId,
    outletId,
    role: StaffRole.MANAGER,
    isSuperAdmin: false,
    tenantStatus: TenantStatus.ACTIVE,
  };

  function createHarness() {
    const mockTx = {
      restaurantTable: {
        findFirst: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn(),
      },
      membership: {
        findFirst: jest.fn(),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
    };

    const prismaMock = {
      runInTenantTx: jest.fn(async (callback: (tx: typeof mockTx) => Promise<unknown>) =>
        callback(mockTx),
      ),
    } as unknown as PrismaService;

    const configMock = {
      get: jest.fn((key: string) => {
        if (key === 'QR_SIGNING_SECRET') return 'test_secret_for_qr_code_signing_32_chars';
        if (key === 'APP_URL') return 'http://localhost:3000';
        return null;
      }),
    } as unknown as ConfigService;

    const tenantContextMock = {
      get: jest.fn(() => ({ ipAddress: '127.0.0.1' })),
    } as unknown as TenantContextService;

    const qrPdfMock = {
      buildQrUrl: jest.fn(() => 'http://localhost:3000/t/test'),
    } as unknown as QrPdfService;

    const service = new TablesService(prismaMock, configMock, tenantContextMock, qrPdfMock);

    return { service, mockTx };
  }

  it('allows a waiter to claim an unassigned table for themselves', async () => {
    const { service, mockTx } = createHarness();

    const tableRecord = {
      id: 'table-1',
      tenantId,
      outletId,
      tableNumber: 'T1',
      capacity: 4,
      status: TableStatus.AVAILABLE,
      isActive: true,
      assignedWaiterId: null,
      assignedWaiter: null,
    };

    mockTx.restaurantTable.findFirst.mockResolvedValue(tableRecord);
    mockTx.membership.findFirst.mockResolvedValue({
      id: waiter1MembershipId,
      user: { id: 'user-waiter-1', name: 'Sunil Waiter' },
    });

    const updatedTable = {
      ...tableRecord,
      assignedWaiterId: waiter1MembershipId,
      assignedWaiter: {
        id: waiter1MembershipId,
        user: { name: 'Sunil Waiter', phone: '+919876543210' },
      },
      qrTokens: [],
    };
    mockTx.restaurantTable.update.mockResolvedValue(updatedTable);

    const result = await service.assignWaiter(waiterPrincipal, 'table-1', waiter1MembershipId);

    expect(mockTx.restaurantTable.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'table-1' },
        data: { assignedWaiterId: waiter1MembershipId },
      }),
    );
    expect(result.assignedWaiter?.name).toBe('Sunil Waiter');
  });

  it('allows a waiter to release a table assigned to themselves', async () => {
    const { service, mockTx } = createHarness();

    const tableRecord = {
      id: 'table-1',
      tenantId,
      outletId,
      tableNumber: 'T1',
      capacity: 4,
      status: TableStatus.AVAILABLE,
      isActive: true,
      assignedWaiterId: waiter1MembershipId,
      assignedWaiter: {
        id: waiter1MembershipId,
        user: { id: 'user-waiter-1', name: 'Sunil Waiter' },
      },
    };

    mockTx.restaurantTable.findFirst.mockResolvedValue(tableRecord);
    mockTx.restaurantTable.update.mockResolvedValue({
      ...tableRecord,
      assignedWaiterId: null,
      assignedWaiter: null,
      qrTokens: [],
    });

    const result = await service.assignWaiter(waiterPrincipal, 'table-1', null);

    expect(mockTx.restaurantTable.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'table-1' },
        data: { assignedWaiterId: null },
      }),
    );
    expect(result.assignedWaiter).toBeNull();
  });

  it('strictly forbids a waiter from assigning a table to another waiter', async () => {
    const { service, mockTx } = createHarness();

    const tableRecord = {
      id: 'table-1',
      tenantId,
      outletId,
      tableNumber: 'T1',
      capacity: 4,
      status: TableStatus.AVAILABLE,
      isActive: true,
      assignedWaiterId: null,
      assignedWaiter: null,
    };

    mockTx.restaurantTable.findFirst.mockResolvedValue(tableRecord);

    await expect(
      service.assignWaiter(waiterPrincipal, 'table-1', waiter2MembershipId),
    ).rejects.toThrow(ForbiddenException);

    expect(mockTx.restaurantTable.update).not.toHaveBeenCalled();
  });

  it('strictly forbids a waiter from releasing a table assigned to another waiter', async () => {
    const { service, mockTx } = createHarness();

    const tableRecord = {
      id: 'table-1',
      tenantId,
      outletId,
      tableNumber: 'T1',
      capacity: 4,
      status: TableStatus.AVAILABLE,
      isActive: true,
      assignedWaiterId: waiter2MembershipId,
      assignedWaiter: {
        id: waiter2MembershipId,
        user: { id: 'user-waiter-2', name: 'Ramesh Colleague' },
      },
    };

    mockTx.restaurantTable.findFirst.mockResolvedValue(tableRecord);

    await expect(service.assignWaiter(waiterPrincipal, 'table-1', null)).rejects.toThrow(
      ForbiddenException,
    );

    expect(mockTx.restaurantTable.update).not.toHaveBeenCalled();
  });

  it('allows a manager or owner to assign any waiter to any table', async () => {
    const { service, mockTx } = createHarness();

    const tableRecord = {
      id: 'table-1',
      tenantId,
      outletId,
      tableNumber: 'T1',
      capacity: 4,
      status: TableStatus.AVAILABLE,
      isActive: true,
      assignedWaiterId: waiter1MembershipId,
      assignedWaiter: {
        id: waiter1MembershipId,
        user: { id: 'user-waiter-1', name: 'Sunil Waiter' },
      },
    };

    mockTx.restaurantTable.findFirst.mockResolvedValue(tableRecord);
    mockTx.membership.findFirst.mockResolvedValue({
      id: waiter2MembershipId,
      user: { id: 'user-waiter-2', name: 'Ramesh Colleague' },
    });

    const updatedTable = {
      ...tableRecord,
      assignedWaiterId: waiter2MembershipId,
      assignedWaiter: {
        id: waiter2MembershipId,
        user: { name: 'Ramesh Colleague', phone: '+919876543211' },
      },
      qrTokens: [],
    };
    mockTx.restaurantTable.update.mockResolvedValue(updatedTable);

    const result = await service.assignWaiter(managerPrincipal, 'table-1', waiter2MembershipId);

    expect(mockTx.restaurantTable.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'table-1' },
        data: { assignedWaiterId: waiter2MembershipId },
      }),
    );
    expect(result.assignedWaiter?.name).toBe('Ramesh Colleague');
  });

  it('throws NotFoundException when table does not exist in outlet', async () => {
    const { service, mockTx } = createHarness();
    mockTx.restaurantTable.findFirst.mockResolvedValue(null);

    await expect(service.assignWaiter(waiterPrincipal, 'non-existent', waiter1MembershipId)).rejects.toThrow(
      NotFoundException,
    );
  });
});

