import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import { DailyTokenService } from './daily-token.service';
import {
  BillLineType,
  BillStatus,
  DiningSessionStatus,
  KitchenStatus,
  OrderItemStatus,
  OrderSource,
  OrderType,
  PaymentMethod as PrismaPaymentMethod,
  PaymentProvider,
  PaymentStatus,
} from '@prisma/client';
import {
  calculateBillTotalsPaise,
  ErrorCode,
  formatSequentialBillNumber,
  TaxMode as SharedTaxMode,
} from '@autonex/shared';
import type { CreateCounterOrderInput } from '@autonex/validation';

@Injectable()
export class CounterTakeawayService {
  private readonly logger = new Logger(CounterTakeawayService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeEventsService,
    private readonly dailyTokens: DailyTokenService,
  ) {}

  /**
   * Places a fast counter or takeaway order with immediate sequential daily token generation,
   * instant KOT dispatch, and optional instantaneous bill settlement at counter.
   */
  async createCounterOrder(params: {
    tenantId: string;
    staffMembershipId: string;
    dto: CreateCounterOrderInput;
    orderType?: OrderType;
  }) {
    const { tenantId, staffMembershipId, dto } = params;
    const orderType = params.orderType ?? OrderType.COUNTER;
    const { outletId, items, notes, customerName, customerPhone, instantPayment } = dto;

    const idempotencyKey = `counter-${outletId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Execute validation + atomic placement inside tenant RLS transaction
    const orderRecord = await this.prisma.runInTenantTx(async (tx) => {
      const outlet = await tx.outlet.findFirst({
        where: { id: outletId, tenantId },
        include: { settings: true },
      });

      if (!outlet) {
        throw new NotFoundException({
          code: ErrorCode.NOT_FOUND,
          message: 'Outlet not found.',
        });
      }

      // Load menu items and validate activity, stock & modifier availability
      const menuItemIds = [...new Set(items.map((i) => i.menuItemId))];
      const menuItems = await tx.menuItem.findMany({
        where: { id: { in: menuItemIds }, tenantId, outletId, isActive: true },
        include: {
          modifierGroups: {
            include: { options: true },
          },
        },
      });

      if (menuItems.length !== menuItemIds.length) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: 'One or more menu items are invalid or inactive.',
        });
      }

      // Process order items with server-computed pricing snapshot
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

      // 1. Get daily sequential token
      const tokenInfo = await this.dailyTokens.getNextDailyToken(tenantId, outletId, tx);

      // 2. Increment KOT sequence
      const updatedOutlet = await tx.outlet.update({
        where: { id: outletId },
        data: { kotSeq: { increment: 1 } },
        select: { kotSeq: true, invoiceSeq: true },
      });
      const kotNumber = updatedOutlet.kotSeq;

      // 3. Create virtual counter session
      const session = await tx.diningSession.create({
        data: {
          tenantId,
          outletId,
          orderType,
          tableId: null,
          openedByMembershipId: staffMembershipId,
          status: instantPayment ? DiningSessionStatus.CLOSED : DiningSessionStatus.ACTIVE,
        },
      });

      // 4. Create Order
      const order = await tx.order.create({
        data: {
          tenantId,
          outletId,
          sessionId: session.id,
          orderType,
          tokenNumber: tokenInfo.tokenNumber,
          kotNumber,
          roundNumber: 1,
          source: OrderSource.STAFF_POS,
          kitchenStatus: KitchenStatus.NEW,
          idempotencyKey,
          subtotalPaise,
          notes,
          customerName,
          customerPhone,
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

      // 5. If instantPayment requested at counter
      let settledBill = null;
      if (instantPayment) {
        const nextInvoiceSeq = updatedOutlet.invoiceSeq + 1;
        await tx.outlet.update({
          where: { id: outletId },
          data: { invoiceSeq: nextInvoiceSeq },
        });

        const billNumber = formatSequentialBillNumber(nextInvoiceSeq);
        const billTotals = calculateBillTotalsPaise({
          itemsSubtotalPaise: subtotalPaise,
          discountPaise: 0,
          gstRateBps: outlet.gstRateBps,
          taxMode: outlet.taxMode as unknown as SharedTaxMode,
          roundOffEnabled: outlet.roundOffEnabled,
        });

        if (instantPayment.amountPaise < billTotals.totalPaise) {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Instant payment amount cannot be less than calculated bill total.',
          });
        }

        const bill = await tx.bill.create({
          data: {
            tenantId,
            outletId,
            sessionId: session.id,
            billNumber,
            orderType,
            status: BillStatus.PAID,
            subtotalPaise: billTotals.itemsSubtotalPaise,
            discountPaise: 0,
            taxMode: outlet.taxMode,
            gstRateBps: outlet.gstRateBps,
            cgstPaise: billTotals.cgstPaise,
            sgstPaise: billTotals.sgstPaise,
            roundOffPaise: billTotals.roundOffPaise,
            totalPaise: billTotals.totalPaise,
            paidPaise: billTotals.totalPaise,
            outletNameSnapshot: outlet.name,
            outletAddressSnapshot: outlet.address,
            gstinSnapshot: outlet.gstin,
            paidAt: new Date(),
            lines: {
              create: [
                ...order.items.map((it) => ({
                  tenantId,
                  orderItemId: it.id,
                  lineType: BillLineType.ITEM,
                  description: it.itemNameSnapshot,
                  quantity: it.quantity,
                  unitAmountPaise: it.unitPricePaise,
                  lineAmountPaise: it.lineTotalPaise,
                })),
                ...(billTotals.cgstPaise > 0
                  ? [
                      {
                        tenantId,
                        lineType: BillLineType.CGST,
                        description: 'CGST',
                        quantity: 1,
                        unitAmountPaise: billTotals.cgstPaise,
                        lineAmountPaise: billTotals.cgstPaise,
                      },
                      {
                        tenantId,
                        lineType: BillLineType.SGST,
                        description: 'SGST',
                        quantity: 1,
                        unitAmountPaise: billTotals.sgstPaise,
                        lineAmountPaise: billTotals.sgstPaise,
                      },
                    ]
                  : []),
              ],
            },
          },
        });

        await tx.paymentAttempt.create({
          data: {
            tenantId,
            outletId,
            billId: bill.id,
            method: instantPayment.method as unknown as PrismaPaymentMethod,
            provider: PaymentProvider.MANUAL,
            amountPaise: bill.totalPaise,
            status: PaymentStatus.SUCCEEDED,
            idempotencyKey: `counter-instant-${bill.id}-${Date.now()}`,
            confirmedByMembershipId: staffMembershipId,
            completedAt: new Date(),
          },
        });

        settledBill = bill;
      }

      // 6. Emit KDS event
      await tx.outboxEvent.create({
        data: {
          tenantId,
          topic: 'kitchen.ticket.created',
          aggregateType: 'Order',
          aggregateId: order.id,
          payloadJson: {
            orderId: order.id,
            kotNumber,
            orderType,
            tokenNumber: tokenInfo.formattedToken,
            itemsCount: order.items.length,
          },
        },
      });

      return {
        order,
        session,
        tokenInfo,
        bill: settledBill,
        subtotalPaise,
      };
    }, tenantId);

    this.realtime.emitToOutlet(outletId, 'counter.order_placed', {
      orderId: orderRecord.order.id,
      tokenNumber: orderRecord.tokenInfo.formattedToken,
      subtotalPaise: orderRecord.subtotalPaise,
      instantSettled: !!orderRecord.bill,
    });

    this.logger.log(
      `Counter order placed: token=${orderRecord.tokenInfo.formattedToken} kot=${orderRecord.order.kotNumber} total=${orderRecord.subtotalPaise}p`,
    );

    return {
      orderId: orderRecord.order.id,
      sessionId: orderRecord.session.id,
      orderType,
      tokenNumber: orderRecord.tokenInfo.tokenNumber,
      formattedToken: orderRecord.tokenInfo.formattedToken,
      kotNumber: orderRecord.order.kotNumber,
      subtotalPaise: orderRecord.subtotalPaise,
      items: orderRecord.order.items,
      bill: orderRecord.bill
        ? {
            id: orderRecord.bill.id,
            billNumber: orderRecord.bill.billNumber,
            totalPaise: orderRecord.bill.totalPaise,
            status: orderRecord.bill.status,
          }
        : null,
    };
  }
}
