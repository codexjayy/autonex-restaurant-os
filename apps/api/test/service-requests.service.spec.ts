import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  DiningSessionStatus,
  ServiceRequestStatus,
  ServiceRequestType,
  TableStatus,
} from '@autonex/shared';
import { ServiceRequestsService } from '../src/modules/service-requests/service-requests.service';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { TablesService } from '../src/modules/tables/tables.service';
import { KitchenGateway } from '../src/modules/kitchen/kitchen.gateway';

describe('ServiceRequestsService', () => {
  let service: ServiceRequestsService;

  const tenantId = '00000000-0000-0000-0000-000000000001';
  const outletId = '00000000-0000-0000-0000-000000000002';
  const tableId = '00000000-0000-0000-0000-000000000003';
  const sessionId = '00000000-0000-0000-0000-000000000004';
  const membershipId = '00000000-0000-0000-0000-000000000005';

  let serviceRequestsDb: any[] = [];
  let sessionsDb: any[] = [];
  let tablesDb: any[] = [];
  let outletSettingsDb: any[] = [];

  const mockKitchenGateway = {
    emitServiceRequestEvent: jest.fn(),
  };

  const mockTablesService = {
    verifyQrTokenAndGetTable: jest.fn().mockResolvedValue({
      table_id: tableId,
      table_number: 'T1',
      table_label: 'Window Side',
      table_floor_section: 'AC Lounge',
      outlet_id: outletId,
      outlet_name: 'Main Branch',
      tenant_id: tenantId,
      tenant_name: 'AutoNex Bistro',
      tenant_status: 'ACTIVE',
      require_waiter_approval: false,
      table_pin_enabled: false,
      qr_version: 1,
    }),
  };

  const mockPrismaService: any = {
    runInTenantTx: jest.fn(async (cb: any) => cb(mockPrismaService)),
    outletSettings: {
      findUnique: jest.fn(async (args: any) => {
        return outletSettingsDb.find((s) => s.outletId === args.where.outletId) || null;
      }),
    },
    serviceRequest: {
      create: jest.fn(async (args: any) => {
        const item = {
          id: `req-${serviceRequestsDb.length + 1}`,
          ...args.data,
          createdAt: new Date(),
          updatedAt: new Date(),
          table: {
            tableNumber: 'T1',
            label: 'Window Side',
            floorSection: 'AC Lounge',
          },
          guest: args.data.guestId ? { displayLabel: 'Guest 1' } : null,
          assignedToMembership: null,
          resolvedByMembership: null,
        };
        serviceRequestsDb.push(item);
        return item;
      }),
      findFirst: jest.fn(async (args: any) => {
        return (
          serviceRequestsDb.find((r) => {
            if (args.where.id && r.id !== args.where.id) return false;
            if (args.where.outletId && r.outletId !== args.where.outletId) return false;
            if (args.where.tableId && r.tableId !== args.where.tableId) return false;
            if (args.where.type && r.type !== args.where.type) return false;
            if (args.where.status?.in && !args.where.status.in.includes(r.status)) return false;
            return true;
          }) || null
        );
      }),
      findMany: jest.fn(async (args: any) => {
        return serviceRequestsDb.filter((r) => {
          if (args.where.outletId && r.outletId !== args.where.outletId) return false;
          if (args.where.tableId && r.tableId !== args.where.tableId) return false;
          if (typeof args.where.status === 'string' && r.status !== args.where.status) return false;
          if (args.where.status?.in && !args.where.status.in.includes(r.status)) return false;
          return true;
        });
      }),
      count: jest.fn(async (args: any) => {
        return serviceRequestsDb.filter((r) => {
          if (args.where.outletId && r.outletId !== args.where.outletId) return false;
          if (args.where.status && r.status !== args.where.status) return false;
          return true;
        }).length;
      }),
      update: jest.fn(async (args: any) => {
        const idx = serviceRequestsDb.findIndex((r) => r.id === args.where.id);
        if (idx === -1) throw new Error('Not found');
        serviceRequestsDb[idx] = {
          ...serviceRequestsDb[idx],
          ...args.data,
          updatedAt: new Date(),
          assignedToMembership: args.data.assignedToMembershipId
            ? { id: args.data.assignedToMembershipId, user: { name: 'Ramesh (Waiter)' } }
            : serviceRequestsDb[idx].assignedToMembership,
          resolvedByMembership: args.data.resolvedByMembershipId
            ? { id: args.data.resolvedByMembershipId, user: { name: 'Ramesh (Waiter)' } }
            : serviceRequestsDb[idx].resolvedByMembership,
        };
        return serviceRequestsDb[idx];
      }),
    },
    diningSession: {
      findFirst: jest.fn(async (args: any) => {
        return (
          sessionsDb.find(
            (s) => s.tableId === args.where.tableId && s.status !== DiningSessionStatus.CLOSED,
          ) || null
        );
      }),
      update: jest.fn(async (args: any) => {
        const idx = sessionsDb.findIndex((s) => s.id === args.where.id);
        if (idx !== -1) {
          sessionsDb[idx] = { ...sessionsDb[idx], ...args.data };
          return sessionsDb[idx];
        }
        return null;
      }),
    },
    restaurantTable: {
      update: jest.fn(async (args: any) => {
        const idx = tablesDb.findIndex((t) => t.id === args.where.id);
        if (idx !== -1) {
          tablesDb[idx] = { ...tablesDb[idx], ...args.data };
          return tablesDb[idx];
        }
        return null;
      }),
    },
    sessionGuest: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
  };

  beforeEach(async () => {
    serviceRequestsDb = [];
    sessionsDb = [
      { id: sessionId, tenantId, outletId, tableId, status: DiningSessionStatus.ACTIVE },
    ];
    tablesDb = [{ id: tableId, status: TableStatus.AVAILABLE }];
    outletSettingsDb = [
      { outletId, qrOrderingEnabled: true, serviceRequestsEnabled: true, defaultLanguage: 'en' },
    ];
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ServiceRequestsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: TablesService, useValue: mockTablesService },
        { provide: KitchenGateway, useValue: mockKitchenGateway },
      ],
    }).compile();

    service = module.get<ServiceRequestsService>(ServiceRequestsService);
  });

  describe('createPublicRequest', () => {
    it('creates a CALL_WAITER service request and emits realtime event', async () => {
      const res = await service.createPublicRequest('valid-token-12345678901234567890', {
        type: ServiceRequestType.CALL_WAITER,
      });

      expect(res.duplicateSuppressed).toBe(false);
      expect(res.request.type).toBe(ServiceRequestType.CALL_WAITER);
      expect(res.request.status).toBe(ServiceRequestStatus.NEW);
      expect(mockKitchenGateway.emitServiceRequestEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId,
          outletId,
          action: 'service_request_created',
          type: ServiceRequestType.CALL_WAITER,
          tableNumber: 'T1',
        }),
      );
    });

    it('creates a WATER request with custom note', async () => {
      const res = await service.createPublicRequest('valid-token-12345678901234567890', {
        type: ServiceRequestType.WATER,
        customMessage: 'Warm water please',
      });

      expect(res.request.customMessage).toBe('Warm water please');
      expect(res.request.type).toBe(ServiceRequestType.WATER);
    });

    it('creates a BILL request and transitions session & table to BILL_REQUESTED', async () => {
      const res = await service.createPublicRequest('valid-token-12345678901234567890', {
        type: ServiceRequestType.BILL,
      });

      expect(res.request.type).toBe(ServiceRequestType.BILL);
      expect(sessionsDb[0].status).toBe(DiningSessionStatus.BILL_REQUESTED);
      expect(tablesDb[0].status).toBe(TableStatus.BILL_REQUESTED);
    });

    it('rejects if outlet has disabled service requests', async () => {
      outletSettingsDb[0].serviceRequestsEnabled = false;

      await expect(
        service.createPublicRequest('valid-token-12345678901234567890', {
          type: ServiceRequestType.CALL_WAITER,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('suppresses rapid duplicate request of the same type within 2 minutes', async () => {
      const first = await service.createPublicRequest('valid-token-12345678901234567890', {
        type: ServiceRequestType.WATER,
      });
      expect(first.duplicateSuppressed).toBe(false);

      const second = await service.createPublicRequest('valid-token-12345678901234567890', {
        type: ServiceRequestType.WATER,
      });
      expect(second.duplicateSuppressed).toBe(true);
      expect(second.request.id).toBe(first.request.id);
    });

    it('enforces table rate limit when exceeding 5 requests in 1 minute', async () => {
      // 5 distinct types to bypass duplicate check
      const types = [
        ServiceRequestType.CALL_WAITER,
        ServiceRequestType.WATER,
        ServiceRequestType.EXTRA_PLATES,
        ServiceRequestType.EXTRA_CUTLERY,
        ServiceRequestType.NAPKINS,
      ];

      for (const t of types) {
        await service.createPublicRequest('valid-token-12345678901234567890', { type: t });
      }

      // 6th request should be rate-limited
      await expect(
        service.createPublicRequest('valid-token-12345678901234567890', {
          type: ServiceRequestType.CLEANING,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects if tenant is locked or suspended', async () => {
      mockTablesService.verifyQrTokenAndGetTable.mockResolvedValueOnce({
        table_id: tableId,
        outlet_id: outletId,
        tenant_id: tenantId,
        tenant_status: 'SUSPENDED',
      });

      await expect(
        service.createPublicRequest('valid-token-12345678901234567890', {
          type: ServiceRequestType.CALL_WAITER,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('staff workflow: list, accept, complete', () => {
    it('allows staff to list, accept, and complete a service request', async () => {
      const created = await service.createPublicRequest('valid-token-12345678901234567890', {
        type: ServiceRequestType.EXTRA_CUTLERY,
      });

      // Staff lists requests
      const list = await service.listStaffRequests(tenantId, outletId, {});
      expect(list.total).toBe(1);
      expect(list.items[0]!.type).toBe(ServiceRequestType.EXTRA_CUTLERY);
      expect(list.items[0]!.status).toBe(ServiceRequestStatus.NEW);

      // Staff accepts request
      const accepted = await service.acceptRequest(
        tenantId,
        outletId,
        created.request.id,
        membershipId,
      );
      expect(accepted.status).toBe(ServiceRequestStatus.ACCEPTED);
      expect(mockKitchenGateway.emitServiceRequestEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'service_request_accepted',
          status: ServiceRequestStatus.ACCEPTED,
        }),
      );

      // Staff marks completed
      const completed = await service.updateRequestStatus(
        tenantId,
        outletId,
        created.request.id,
        ServiceRequestStatus.COMPLETED,
        membershipId,
      );
      expect(completed.status).toBe(ServiceRequestStatus.COMPLETED);
      expect(mockKitchenGateway.emitServiceRequestEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'service_request_status_updated',
          status: ServiceRequestStatus.COMPLETED,
        }),
      );
    });

    it('throws NotFoundException if accepting non-existent request', async () => {
      await expect(
        service.acceptRequest(tenantId, outletId, 'non-existent-id', membershipId),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException if accepting an already completed request', async () => {
      const created = await service.createPublicRequest('valid-token-12345678901234567890', {
        type: ServiceRequestType.NAPKINS,
      });

      await service.updateRequestStatus(
        tenantId,
        outletId,
        created.request.id,
        ServiceRequestStatus.COMPLETED,
        membershipId,
      );

      await expect(
        service.acceptRequest(tenantId, outletId, created.request.id, membershipId),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('getPublicTableRequests', () => {
    it('returns active requests for public table view', async () => {
      await service.createPublicRequest('valid-token-12345678901234567890', {
        type: ServiceRequestType.WATER,
      });

      const publicRequests = await service.getPublicTableRequests(
        'valid-token-12345678901234567890',
      );
      expect(publicRequests.length).toBe(1);
      expect(publicRequests[0]!.type).toBe(ServiceRequestType.WATER);
      expect(publicRequests[0]!.status).toBe(ServiceRequestStatus.NEW);
    });
  });
});
