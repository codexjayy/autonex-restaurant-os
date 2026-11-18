import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DiningSessionStatus,
  ErrorCode,
  ServiceRequestStatus,
  ServiceRequestType,
  TableStatus,
} from '@autonex/shared';
import type { Prisma } from '@prisma/client';
import { sha256Hex } from '../../common/security/crypto.util';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TablesService } from '../tables/tables.service';
import { KitchenGateway } from '../kitchen/kitchen.gateway';
import { StructuredLoggerService } from '../../common/logging/structured-logger.service';
import {
  CreateServiceRequestDto,
  QueryServiceRequestsDto,
} from './dto/service-request.dto';

@Injectable()
export class ServiceRequestsService {
  private readonly logger = new StructuredLoggerService(ServiceRequestsService.name);
  // Rate limiting map: tableId -> timestamps of recent requests in ms
  private readonly tableRateLimits = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly tablesService: TablesService,
    private readonly kitchenGateway: KitchenGateway,
  ) {}

  private checkTableRateLimit(tableId: string): void {
    const now = Date.now();
    const timestamps = this.tableRateLimits.get(tableId) || [];
    const validTimestamps = timestamps.filter((t) => now - t < 60_000);

    if (validTimestamps.length >= 5) {
      throw new BadRequestException({
        code: ErrorCode.SERVICE_REQUEST_RATE_LIMITED,
        message: 'Please wait a moment before sending another service request.',
      });
    }

    validTimestamps.push(now);
    this.tableRateLimits.set(tableId, validTimestamps);
  }

  /**
   * Public customer endpoint to submit a service request from a table QR code.
   * Frictionless, rate-limited, and duplicate-suppressed.
   */
  async createPublicRequest(
    rawToken: string,
    dto: CreateServiceRequestDto,
    rawGuestToken?: string,
  ) {
    const resolved = await this.tablesService.verifyQrTokenAndGetTable(rawToken);

    if (
      resolved.tenant_status === 'LOCKED' ||
      resolved.tenant_status === 'SUSPENDED' ||
      resolved.tenant_status === 'REJECTED'
    ) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'This restaurant is not currently accepting table service requests.',
      });
    }

    this.checkTableRateLimit(resolved.table_id);

    return this.prisma.runInTenantTx(async (tx) => {
      // 1. Check if outlet has disabled service requests
      const settings = await tx.outletSettings.findUnique({
        where: { outletId: resolved.outlet_id },
      });
      if (settings && settings.serviceRequestsEnabled === false) {
        throw new BadRequestException({
          code: ErrorCode.SERVICE_REQUESTS_DISABLED,
          message: 'Digital service requests are currently disabled for this outlet.',
        });
      }

      // 2. Prevent rapid duplicate spam for the same request type within 2 minutes
      const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
      const existingActive = await tx.serviceRequest.findFirst({
        where: {
          tableId: resolved.table_id,
          type: dto.type,
          status: { in: [ServiceRequestStatus.NEW, ServiceRequestStatus.ACCEPTED] },
          createdAt: { gte: twoMinutesAgo },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (existingActive) {
        // Return existing active request rather than creating duplicates
        return {
          request: existingActive,
          duplicateSuppressed: true,
          message: 'Your request has already been received and staff has been notified.',
        };
      }

      // 3. Find any active dining session and guest
      const session = await tx.diningSession.findFirst({
        where: {
          tableId: resolved.table_id,
          status: { not: DiningSessionStatus.CLOSED },
        },
      });

      let guestId: string | null = null;
      if (rawGuestToken && rawGuestToken.trim().length >= 20 && session) {
        const guestHash = sha256Hex(rawGuestToken.trim());
        const guest = await tx.sessionGuest.findFirst({
          where: { sessionId: session.id, guestTokenHash: guestHash },
        });
        if (guest) {
          guestId = guest.id;
        }
      }

      // 4. Create the service request
      const created = await tx.serviceRequest.create({
        data: {
          tenantId: resolved.tenant_id,
          outletId: resolved.outlet_id,
          tableId: resolved.table_id,
          sessionId: session?.id ?? null,
          guestId,
          type: dto.type,
          status: ServiceRequestStatus.NEW,
          customMessage: dto.customMessage?.trim() || null,
        },
        include: {
          table: { select: { tableNumber: true, label: true, floorSection: true } },
          guest: { select: { displayLabel: true } },
        },
      });

      // 5. If BILL request, update session & table status to BILL_REQUESTED if active
      if (dto.type === ServiceRequestType.BILL && session && session.status === DiningSessionStatus.ACTIVE) {
        await tx.diningSession.update({
          where: { id: session.id },
          data: {
            status: DiningSessionStatus.BILL_REQUESTED,
            billRequestedAt: new Date(),
          },
        });
        await tx.restaurantTable.update({
          where: { id: resolved.table_id },
          data: { status: TableStatus.BILL_REQUESTED },
        });
      }

      // 6. Broadcast real-time event to staff floor dashboard
      this.kitchenGateway.emitServiceRequestEvent({
        tenantId: resolved.tenant_id,
        outletId: resolved.outlet_id,
        action: 'service_request_created',
        requestId: created.id,
        tableId: resolved.table_id,
        tableNumber: created.table.tableNumber,
        tableLabel: created.table.label,
        floorSection: created.table.floorSection,
        type: created.type,
        status: created.status,
        customMessage: created.customMessage,
        createdAt: created.createdAt.toISOString(),
      });

      this.logger.log(
        `ServiceRequest created: id=${created.id} type=${created.type} table=${created.table.tableNumber}`,
        ServiceRequestsService.name,
      );

      return {
        request: created,
        duplicateSuppressed: false,
        message: 'Request sent to restaurant staff.',
      };
    }, resolved.tenant_id);
  }

  /**
   * Public read endpoint for table guests to view live status of their table's requests.
   */
  async getPublicTableRequests(rawToken: string) {
    const resolved = await this.tablesService.verifyQrTokenAndGetTable(rawToken);

    return this.prisma.runInTenantTx(async (tx) => {
      const requests = await tx.serviceRequest.findMany({
        where: {
          tableId: resolved.table_id,
          status: {
            in: [
              ServiceRequestStatus.NEW,
              ServiceRequestStatus.ACCEPTED,
              ServiceRequestStatus.IN_PROGRESS,
            ],
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          assignedToMembership: {
            select: { user: { select: { name: true } } },
          },
        },
      });

      return requests.map((r) => ({
        id: r.id,
        type: r.type,
        status: r.status,
        customMessage: r.customMessage,
        assignedStaffName: r.assignedToMembership?.user?.name ?? null,
        acceptedAt: r.acceptedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      }));
    }, resolved.tenant_id);
  }

  /**
   * Staff endpoint to list active and historical service requests for an outlet.
   */
  async listStaffRequests(
    tenantId: string,
    outletId: string,
    query: QueryServiceRequestsDto,
  ) {
    return this.prisma.runInTenantTx(async (tx) => {
      const where: Prisma.ServiceRequestWhereInput = {
        outletId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.tableId ? { tableId: query.tableId } : {}),
      };

      const [total, items] = await Promise.all([
        tx.serviceRequest.count({ where }),
        tx.serviceRequest.findMany({
          where,
          orderBy: [
            { createdAt: 'desc' },
          ],
          take: query.limit ?? 50,
          skip: query.offset ?? 0,
          include: {
            table: { select: { id: true, tableNumber: true, label: true, floorSection: true } },
            guest: { select: { id: true, displayLabel: true } },
            assignedToMembership: {
              select: { id: true, user: { select: { name: true } } },
            },
            resolvedByMembership: {
              select: { id: true, user: { select: { name: true } } },
            },
          },
        }),
      ]);

      return {
        total,
        items: items.map((r) => ({
          id: r.id,
          tenantId: r.tenantId,
          outletId: r.outletId,
          tableId: r.tableId,
          tableNumber: r.table.tableNumber,
          tableLabel: r.table.label,
          floorSection: r.table.floorSection,
          sessionId: r.sessionId,
          guestId: r.guestId,
          guestLabel: r.guest?.displayLabel ?? null,
          type: r.type,
          status: r.status,
          customMessage: r.customMessage,
          assignedToMembershipId: r.assignedToMembershipId,
          assignedStaffName: r.assignedToMembership?.user?.name ?? null,
          resolvedByMembershipId: r.resolvedByMembershipId,
          resolvedStaffName: r.resolvedByMembership?.user?.name ?? null,
          acceptedAt: r.acceptedAt?.toISOString() ?? null,
          resolvedAt: r.resolvedAt?.toISOString() ?? null,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
      };
    }, tenantId);
  }

  /**
   * Staff accepts an incoming service request ("Staff on the Way").
   */
  async acceptRequest(
    tenantId: string,
    outletId: string,
    requestId: string,
    membershipId: string,
  ) {
    return this.prisma.runInTenantTx(async (tx) => {
      const existing = await tx.serviceRequest.findFirst({
        where: { id: requestId, outletId },
        include: {
          table: { select: { tableNumber: true, label: true, floorSection: true } },
        },
      });

      if (!existing) {
        throw new NotFoundException({
          code: ErrorCode.SERVICE_REQUEST_NOT_FOUND,
          message: 'Service request not found.',
        });
      }

      if (
        existing.status === ServiceRequestStatus.COMPLETED ||
        existing.status === ServiceRequestStatus.CANCELLED
      ) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: `Service request is already ${existing.status.toLowerCase()}.`,
        });
      }

      const updated = await tx.serviceRequest.update({
        where: { id: requestId },
        data: {
          status: ServiceRequestStatus.ACCEPTED,
          assignedToMembershipId: membershipId,
          acceptedAt: new Date(),
        },
        include: {
          table: { select: { tableNumber: true, label: true, floorSection: true } },
          assignedToMembership: {
            select: { user: { select: { name: true } } },
          },
        },
      });

      this.kitchenGateway.emitServiceRequestEvent({
        tenantId,
        outletId,
        action: 'service_request_accepted',
        requestId: updated.id,
        tableId: updated.tableId,
        tableNumber: updated.table.tableNumber,
        tableLabel: updated.table.label,
        type: updated.type,
        status: updated.status,
        assignedStaffName: updated.assignedToMembership?.user?.name ?? null,
        acceptedAt: updated.acceptedAt?.toISOString() ?? null,
      });

      return updated;
    }, tenantId);
  }

  /**
   * Staff marks a service request IN_PROGRESS, COMPLETED, or CANCELLED.
   */
  async updateRequestStatus(
    tenantId: string,
    outletId: string,
    requestId: string,
    status: ServiceRequestStatus,
    membershipId: string,
  ) {
    return this.prisma.runInTenantTx(async (tx) => {
      const existing = await tx.serviceRequest.findFirst({
        where: { id: requestId, outletId },
        include: {
          table: { select: { tableNumber: true, label: true, floorSection: true } },
        },
      });

      if (!existing) {
        throw new NotFoundException({
          code: ErrorCode.SERVICE_REQUEST_NOT_FOUND,
          message: 'Service request not found.',
        });
      }

      const isResolved =
        status === ServiceRequestStatus.COMPLETED ||
        status === ServiceRequestStatus.CANCELLED;

      const updated = await tx.serviceRequest.update({
        where: { id: requestId },
        data: {
          status,
          ...(isResolved
            ? {
                resolvedByMembershipId: membershipId,
                resolvedAt: new Date(),
              }
            : {}),
        },
        include: {
          table: { select: { tableNumber: true, label: true, floorSection: true } },
          assignedToMembership: {
            select: { user: { select: { name: true } } },
          },
          resolvedByMembership: {
            select: { user: { select: { name: true } } },
          },
        },
      });

      this.kitchenGateway.emitServiceRequestEvent({
        tenantId,
        outletId,
        action: 'service_request_status_updated',
        requestId: updated.id,
        tableId: updated.tableId,
        tableNumber: updated.table.tableNumber,
        tableLabel: updated.table.label,
        type: updated.type,
        status: updated.status,
        resolvedStaffName: updated.resolvedByMembership?.user?.name ?? null,
        resolvedAt: updated.resolvedAt?.toISOString() ?? null,
      });

      return updated;
    }, tenantId);
  }
}
