import { BadRequestException } from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { TableStatus } from '@autonex/shared';
import { MergeTablesDto, TransferTableDto } from '../src/modules/tables/dto/table.dto';
import { TableOperationsService } from '../src/modules/tables/table-operations.service';

describe('Phase 1 Core POS — Table Operations Engine (Transfer & Merge)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const outletId = '22222222-2222-4222-8222-222222222222';
  const staffMembershipId = '33333333-3333-4333-8333-333333333333';
  const staffUserId = '44444444-4444-4444-8444-444444444444';

  describe('transferTable', () => {
    it('transfers active table session to an available destination table inside runInTenantTx with real actorUserId', async () => {
      const fromTable = {
        id: 'tbl-1',
        tableNumber: 'T1',
        status: TableStatus.OCCUPIED,
        isActive: true,
      };

      const toTable = {
        id: 'tbl-2',
        tableNumber: 'T2',
        status: TableStatus.AVAILABLE,
        isActive: true,
      };

      const activeSession = {
        id: 'session-t1',
        tableId: 'tbl-1',
        status: 'ACTIVE',
        orders: [{ id: 'order-1' }, { id: 'order-2' }],
      };

      let sourceUpdated = false;
      let destUpdated = false;
      let sessionUpdated = false;
      let outboxCreated = false;

      const txMock = {
        restaurantTable: {
          findFirst: jest.fn().mockImplementation(({ where }) => {
            if (where.id === 'tbl-1') return Promise.resolve(fromTable);
            if (where.id === 'tbl-2') return Promise.resolve(toTable);
            return Promise.resolve(null);
          }),
          update: jest.fn().mockImplementation((args) => {
            if (args.where.id === 'tbl-1' && args.data.status === TableStatus.AVAILABLE) {
              sourceUpdated = true;
            }
            if (args.where.id === 'tbl-2' && args.data.status === TableStatus.OCCUPIED) {
              destUpdated = true;
            }
            return args.data;
          }),
        },
        diningSession: {
          findFirst: jest.fn().mockResolvedValue(activeSession),
          update: jest.fn().mockImplementation((args) => {
            if (args.where.id === 'session-t1' && args.data.tableId === 'tbl-2') {
              sessionUpdated = true;
            }
            return { ...activeSession, tableId: 'tbl-2' };
          }),
        },
        membership: {
          findFirst: jest.fn().mockResolvedValue({ userId: staffUserId }),
        },
        outboxEvent: {
          create: jest.fn().mockImplementation((args) => {
            if (args.data.topic === 'table.transferred') {
              outboxCreated = true;
            }
            return { id: 'outbox-tx-1' };
          }),
        },
        auditLog: {
          create: jest.fn().mockResolvedValue({ id: 'audit-tx-1' }),
        },
      };

      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation(async (callback) => callback(txMock)),
      } as any;

      const realtimeMock = { emitToOutlet: jest.fn() } as any;
      const managerApprovalMock = { authorizeAction: jest.fn() } as any;

      const service = new TableOperationsService(prismaMock, realtimeMock, managerApprovalMock);

      const result = await service.transferTable({
        tenantId,
        outletId,
        fromTableId: 'tbl-1',
        toTableId: 'tbl-2',
        staffMembershipId,
        reason: 'Customer requested window seat',
      });

      expect(prismaMock.runInTenantTx).toHaveBeenCalledWith(expect.any(Function), tenantId);
      expect(result.sessionId).toBe('session-t1');
      expect(result.fromTableNumber).toBe('T1');
      expect(result.toTableNumber).toBe('T2');
      expect(sessionUpdated).toBe(true);
      expect(sourceUpdated).toBe(true);
      expect(destUpdated).toBe(true);
      expect(outboxCreated).toBe(true);
      expect(txMock.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ actorUserId: staffUserId }),
        }),
      );
      expect(realtimeMock.emitToOutlet).toHaveBeenCalledWith(
        outletId,
        'table.transferred',
        expect.objectContaining({ fromTableNumber: 'T1', toTableNumber: 'T2' }),
      );
    });

    it('rejects transfer when destination table is already occupied', async () => {
      const fromTable = {
        id: 'tbl-1',
        tableNumber: 'T1',
        status: TableStatus.OCCUPIED,
        isActive: true,
      };
      const toTable = {
        id: 'tbl-2',
        tableNumber: 'T2',
        status: TableStatus.OCCUPIED,
        isActive: true,
      };

      const txMock = {
        restaurantTable: {
          findFirst: jest.fn().mockImplementation(({ where }) => {
            if (where.id === 'tbl-1') return Promise.resolve(fromTable);
            if (where.id === 'tbl-2') return Promise.resolve(toTable);
            return Promise.resolve(null);
          }),
        },
        diningSession: {
          findFirst: jest
            .fn()
            .mockResolvedValue({ id: 'session-1', tableId: 'tbl-1', status: 'ACTIVE' }),
        },
      };

      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation(async (callback) => callback(txMock)),
      } as any;

      const service = new TableOperationsService(prismaMock, {} as any, {} as any);

      await expect(
        service.transferTable({
          tenantId,
          outletId,
          fromTableId: 'tbl-1',
          toTableId: 'tbl-2',
          staffMembershipId,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('mergeTables', () => {
    it('merges multiple tables into target primary table session atomically inside runInTenantTx', async () => {
      const sourceTables = [
        { id: 'tbl-1', tableNumber: 'T1', status: TableStatus.OCCUPIED, isActive: true },
        { id: 'tbl-2', tableNumber: 'T2', status: TableStatus.OCCUPIED, isActive: true },
      ];

      const primarySession = {
        id: 'sess-primary-1',
        tableId: 'tbl-1',
        status: 'ACTIVE',
        orders: [{ id: 'ord-1' }],
      };

      const secondarySession = {
        id: 'sess-secondary-2',
        tableId: 'tbl-2',
        status: 'ACTIVE',
        orders: [{ id: 'ord-2' }],
      };

      let secondaryClosed = false;
      let ordersReassigned = false;

      const txMock = {
        order: {
          updateMany: jest.fn().mockImplementation((args) => {
            if (args.data.sessionId === 'sess-primary-1') {
              ordersReassigned = true;
            }
            return { count: 1 };
          }),
          count: jest.fn().mockResolvedValue(2),
        },
        diningSession: {
          findFirst: jest.fn().mockResolvedValue(primarySession),
          findMany: jest.fn().mockResolvedValue([secondarySession]),
          update: jest.fn().mockImplementation((args) => {
            if (
              args.where.id === 'sess-secondary-2' &&
              args.data.mergedIntoSessionId === 'sess-primary-1'
            ) {
              secondaryClosed = true;
            }
            return args.data;
          }),
        },
        restaurantTable: {
          findMany: jest.fn().mockResolvedValue(sourceTables),
          update: jest.fn().mockResolvedValue({ id: 'tbl-2', status: TableStatus.AVAILABLE }),
          updateMany: jest.fn().mockResolvedValue({ count: 2 }),
        },
        membership: {
          findFirst: jest.fn().mockResolvedValue({ userId: staffUserId }),
        },
        auditLog: {
          create: jest.fn().mockResolvedValue({ id: 'audit-merge-1' }),
        },
        outboxEvent: {
          create: jest.fn().mockResolvedValue({ id: 'outbox-merge-1' }),
        },
      };

      const prismaMock = {
        runInTenantTx: jest.fn().mockImplementation(async (callback) => callback(txMock)),
      } as any;

      const realtimeMock = { emitToOutlet: jest.fn() } as any;
      const managerApprovalMock = { authorizeAction: jest.fn() } as any;

      const service = new TableOperationsService(prismaMock, realtimeMock, managerApprovalMock);

      const result = await service.mergeTables({
        tenantId,
        outletId,
        sourceTableIds: ['tbl-2'],
        targetTableId: 'tbl-1',
        staffMembershipId,
        staffUserId,
        reason: 'Large family joined tables',
      });

      expect(prismaMock.runInTenantTx).toHaveBeenCalledWith(expect.any(Function), tenantId);
      expect(result.primarySessionId).toBe('sess-primary-1');
      expect(result.primaryTableNumber).toBe('T1');
      expect(secondaryClosed).toBe(true);
      expect(ordersReassigned).toBe(true);
      expect(txMock.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ actorUserId: staffUserId }),
        }),
      );
      expect(realtimeMock.emitToOutlet).toHaveBeenCalledWith(
        outletId,
        'table.merged',
        expect.objectContaining({ primarySessionId: 'sess-primary-1' }),
      );
    });

    it('rejects non-UUID payloads in TransferTableDto and MergeTablesDto', async () => {
      const badTransfer = plainToInstance(TransferTableDto, {
        fromTableId: 'not-a-uuid',
        toTableId: 'also-invalid',
      });
      const transferErrors = await validate(badTransfer);
      expect(transferErrors.length).toBeGreaterThan(0);

      const badMerge = plainToInstance(MergeTablesDto, {
        sourceTableIds: [],
        targetTableId: 'bad-target',
      });
      const mergeErrors = await validate(badMerge);
      expect(mergeErrors.length).toBeGreaterThan(0);
    });
  });
});
