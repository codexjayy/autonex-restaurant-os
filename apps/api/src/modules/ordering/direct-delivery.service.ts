import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import {
  DeliveryStatus,
  DiningSessionStatus,
  KitchenStatus,
  OrderItemStatus,
  OrderSource,
  OrderType,
} from '@prisma/client';
import { ErrorCode } from '@autonex/shared';
import type {
  CreateDirectDeliveryOrderInput,
  UpdateDeliveryStatusInput,
} from '@autonex/validation';

@Injectable()
export class DirectDeliveryService {
  private readonly logger = new Logger(DirectDeliveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeEventsService,
  ) {}

  /**
   * Places a direct delivery order with customer details, address, delivery charge, and KOT dispatch.
   */
  async createDeliveryOrder(params: {
    tenantId: string;
    staffMembershipId: string;
    dto: CreateDirectDeliveryOrderInput;
  }) {
    const { tenantId, staffMembershipId, dto } = params;
    const {
      outletId,
      customerName,
      customerPhone,
      deliveryAddress,
      deliveryChargePaise = 0,
      riderName,
      riderPhone,
      items,
      notes,
    } = dto;

    const idempotencyKey = `delivery-${outletId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const result = await this.prisma.runInTenantTx(async (tx) => {
      const outlet = await tx.outlet.findFirst({
        where: { id: outletId, tenantId },
      });

      if (!outlet) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Outlet not found.',
        });
      }

      const menuItemIds = [...new Set(items.map((i) => i.menuItemId))];
      const menuItems = await tx.menuItem.findMany({
        where: { id: { in: menuItemIds }, tenantId, outletId, isActive: true },
        include: { modifierGroups: { include: { options: true } } },
      });

      if (menuItems.length !== menuItemIds.length) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'One or more menu items are invalid or inactive.',
        });
      }

      let subtotalPaise = 0;
      const preparedItems = items.map((reqItem) => {
        const mi = menuItems.find((m) => m.id === reqItem.menuItemId)!;
        if (mi.inStock === false) {
          throw new ConflictException({
            code: ErrorCode.OUT_OF_STOCK,
            message: `"${mi.name}" is currently out of stock.`,
            details: { menuItemId: mi.id },
          });
        }

        let unitPricePaise = mi.basePricePaise;
        const modifiersSnapshot: Array<{ id: string; name: string; priceDeltaPaise: number }> = [];

        if (reqItem.selectedModifierOptionIds && reqItem.selectedModifierOptionIds.length > 0) {
          for (const modId of reqItem.selectedModifierOptionIds) {
            let matchedOpt: (typeof mi.modifierGroups)[number]['options'][number] | undefined;
            for (const group of mi.modifierGroups) {
              const opt = group.options.find((o) => o.id === modId);
              if (opt) {
                matchedOpt = opt;
                break;
              }
            }
            if (!matchedOpt) {
              throw new BadRequestException({
                code: ErrorCode.VALIDATION_ERROR,
                message: `Invalid modifier option selected for "${mi.name}".`,
                details: { menuItemId: mi.id, modifierOptionId: modId },
              });
            }
            if (matchedOpt.inStock === false) {
              throw new ConflictException({
                code: ErrorCode.OUT_OF_STOCK,
                message: `Add-on "${matchedOpt.name}" for "${mi.name}" is currently out of stock.`,
                details: { menuItemId: mi.id, modifierOptionId: matchedOpt.id },
              });
            }
            unitPricePaise += matchedOpt.priceDeltaPaise;
            modifiersSnapshot.push({
              id: matchedOpt.id,
              name: matchedOpt.name,
              priceDeltaPaise: matchedOpt.priceDeltaPaise,
            });
          }
        }

        const lineTotalPaise = unitPricePaise * reqItem.quantity;
        subtotalPaise += lineTotalPaise;

        return {
          menuItemId: mi.id,
          itemNameSnapshot: mi.name,
          dietaryTypeSnapshot: mi.dietaryType,
          basePricePaiseSnapshot: mi.basePricePaise,
          unitPricePaise,
          quantity: reqItem.quantity,
          lineTotalPaise,
          prepNotes: reqItem.prepNotes,
          kitchenStationSnapshot: mi.kitchenStation,
          modifiersSnapshotJson: modifiersSnapshot,
        };
      });

      const updatedOutlet = await tx.outlet.update({
        where: { id: outletId },
        data: { kotSeq: { increment: 1 } },
        select: { kotSeq: true },
      });
      const kotNumber = updatedOutlet.kotSeq;

      // Virtual session for delivery
      const session = await tx.diningSession.create({
        data: {
          tenantId,
          outletId,
          orderType: OrderType.DELIVERY,
          tableId: null,
          openedByMembershipId: staffMembershipId,
          status: DiningSessionStatus.ACTIVE,
        },
      });

      const order = await tx.order.create({
        data: {
          tenantId,
          outletId,
          sessionId: session.id,
          orderType: OrderType.DELIVERY,
          deliveryStatus: DeliveryStatus.PENDING,
          customerName,
          customerPhone,
          deliveryAddress,
          riderName,
          riderPhone,
          deliveryChargePaise,
          kotNumber,
          roundNumber: 1,
          source: OrderSource.STAFF_POS,
          kitchenStatus: KitchenStatus.NEW,
          idempotencyKey,
          subtotalPaise,
          notes,
          placedByMembershipId: staffMembershipId,
          items: {
            create: preparedItems.map((pi) => ({
              tenantId,
              menuItemId: pi.menuItemId,
              itemNameSnapshot: pi.itemNameSnapshot,
              dietaryTypeSnapshot: pi.dietaryTypeSnapshot,
              basePricePaiseSnapshot: pi.basePricePaiseSnapshot,
              unitPricePaise: pi.unitPricePaise,
              quantity: pi.quantity,
              lineTotalPaise: pi.lineTotalPaise,
              prepNotes: pi.prepNotes,
              kitchenStationSnapshot: pi.kitchenStationSnapshot,
              modifiersSnapshotJson: pi.modifiersSnapshotJson,
              status: OrderItemStatus.ACTIVE,
            })),
          },
        },
        include: { items: true },
      });

      await tx.outboxEvent.create({
        data: {
          tenantId,
          topic: 'delivery.order_created',
          aggregateType: 'Order',
          aggregateId: order.id,
          payloadJson: {
            orderId: order.id,
            kotNumber,
            customerName,
            customerPhone,
            deliveryAddress,
            deliveryChargePaise,
          },
        },
      });

      return { order, session, subtotalPaise };
    }, tenantId);

    this.realtime.emitToOutlet(outletId, 'delivery.order_placed', {
      orderId: result.order.id,
      customerName,
      deliveryStatus: DeliveryStatus.PENDING,
      subtotalPaise: result.subtotalPaise,
      deliveryChargePaise,
    });

    this.logger.log(
      `Delivery order placed: id=${result.order.id} customer=${customerName} subtotal=${result.subtotalPaise}p`,
    );

    return {
      orderId: result.order.id,
      sessionId: result.session.id,
      orderType: OrderType.DELIVERY,
      deliveryStatus: result.order.deliveryStatus,
      customerName,
      customerPhone,
      deliveryAddress,
      deliveryChargePaise,
      kotNumber: result.order.kotNumber,
      subtotalPaise: result.subtotalPaise,
      items: result.order.items,
    };
  }

  /**
   * Updates direct delivery order status (e.g. DISPATCHED, DELIVERED) and rider info.
   */
  async updateDeliveryStatus(params: {
    tenantId: string;
    outletId: string;
    orderId: string;
    staffMembershipId: string;
    actorUserId?: string;
    dto: UpdateDeliveryStatusInput;
  }) {
    const { tenantId, outletId, orderId, staffMembershipId, actorUserId, dto } = params;
    const { deliveryStatus, riderName, riderPhone } = dto;

    const updated = await this.prisma.runInTenantTx(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, tenantId, outletId, orderType: OrderType.DELIVERY },
      });

      if (!order) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Delivery order not found.',
        });
      }

      const saved = await tx.order.update({
        where: { id: order.id },
        data: {
          deliveryStatus: deliveryStatus as unknown as DeliveryStatus,
          ...(riderName ? { riderName } : {}),
          ...(riderPhone ? { riderPhone } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: actorUserId ?? staffMembershipId,
          actorRole: 'STAFF',
          action: 'DELIVERY_STATUS_UPDATE',
          entityType: 'Order',
          entityId: order.id,
          afterJson: {
            fromStatus: order.deliveryStatus,
            toStatus: deliveryStatus,
            riderName: saved.riderName,
            riderPhone: saved.riderPhone,
          },
        },
      });

      return saved;
    }, tenantId);

    this.realtime.emitToOutlet(outletId, 'delivery.status_changed', {
      orderId: updated.id,
      deliveryStatus: updated.deliveryStatus,
      riderName: updated.riderName,
    });

    this.logger.log(`Delivery order ${updated.id} updated to status=${deliveryStatus}`);

    return updated;
  }

  /**
   * Lists active delivery orders for the outlet.
   */
  async listDeliveryOrders(tenantId: string, outletId: string) {
    return this.prisma.runInTenantTx(
      (tx) =>
        tx.order.findMany({
          where: {
            tenantId,
            outletId,
            orderType: OrderType.DELIVERY,
          },
          include: {
            items: true,
            session: { select: { id: true, status: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
      tenantId,
    );
  }
}
