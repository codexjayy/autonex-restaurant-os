import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import {
  BillLineType,
  BillStatus as PrismaBillStatus,
  SplitType as PrismaSplitType,
} from '@prisma/client';
import {
  calculateEqualSplitBills,
  calculateItemSplitBills,
  ErrorCode,
  formatSequentialBillNumber,
  TaxMode,
} from '@autonex/shared';
import type { ItemSplitAssignmentDto } from '@autonex/types';

@Injectable()
export class SplitBillService {
  private readonly logger = new Logger(SplitBillService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeEventsService,
  ) {}

  /**
   * Splits an open bill into N equal shares using exact integer paise arithmetic.
   */
  async equalSplitBill(params: {
    tenantId: string;
    outletId: string;
    billId: string;
    splitCount: number;
    staffMembershipId: string;
  }) {
    const { tenantId, outletId, billId, splitCount, staffMembershipId } = params;

    if (!Number.isInteger(splitCount) || splitCount < 2 || splitCount > 20) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Split count must be between 2 and 20.',
      });
    }

    const bill = await this.prisma.bill.findFirst({
      where: { id: billId, tenantId, outletId },
      include: {
        lines: true,
        outlet: true,
        session: { include: { table: true } },
      },
    });

    if (!bill) {
      throw new NotFoundException({
        code: ErrorCode.BILL_NOT_FOUND,
        message: 'Bill not found.',
      });
    }

    if (bill.status !== PrismaBillStatus.OPEN) {
      throw new BadRequestException({
        code: ErrorCode.CONFLICT,
        message: `Cannot split a bill with status ${bill.status}. Only OPEN bills can be split.`,
      });
    }

    if (bill.parentBillId) {
      throw new BadRequestException({
        code: ErrorCode.CONFLICT,
        message: 'Cannot split an already split sub-bill.',
      });
    }

    const shares = calculateEqualSplitBills({
      subtotalPaise: bill.subtotalPaise,
      discountPaise: bill.discountPaise,
      serviceChargePaise: bill.serviceChargePaise,
      cgstPaise: bill.cgstPaise,
      sgstPaise: bill.sgstPaise,
      deliveryChargePaise: bill.deliveryChargePaise,
      tipPaise: bill.tipPaise,
      totalPaise: bill.totalPaise,
      splitCount,
    });

    const childBills = await this.prisma.$transaction(async (tx) => {
      // Mark parent bill as split
      await tx.bill.update({
        where: { id: bill.id },
        data: {
          splitType: PrismaSplitType.EQUAL_SPLIT,
          splitTotalShares: splitCount,
        },
      });

      // Get next sequence numbers for child bills
      const outlet = await tx.outlet.update({
        where: { id: outletId },
        data: { invoiceSeq: { increment: splitCount } },
        select: { invoiceSeq: true },
      });

      const startSeq = outlet.invoiceSeq - splitCount + 1;
      const createdChildBills = [];

      for (let i = 0; i < splitCount; i++) {
        const share = shares[i]!;
        const billNumber = formatSequentialBillNumber(startSeq + i);

        const childBill = await tx.bill.create({
          data: {
            tenantId,
            outletId,
            sessionId: bill.sessionId,
            billNumber,
            status: PrismaBillStatus.OPEN,
            orderType: bill.orderType,
            parentBillId: bill.id,
            splitType: PrismaSplitType.EQUAL_SPLIT,
            splitShareIndex: i,
            splitTotalShares: splitCount,
            subtotalPaise: share.subtotalPaise,
            discountPaise: share.discountPaise,
            discountReason: bill.discountReason,
            taxMode: bill.taxMode,
            gstRateBps: bill.gstRateBps,
            cgstPaise: share.cgstPaise,
            sgstPaise: share.sgstPaise,
            serviceChargeRateBps: bill.serviceChargeRateBps,
            serviceChargePaise: share.serviceChargePaise,
            serviceChargeOptOut: bill.serviceChargeOptOut,
            deliveryChargePaise: share.deliveryChargePaise,
            tipPaise: share.tipPaise,
            totalPaise: share.totalPaise,
            gstinSnapshot: bill.gstinSnapshot,
            outletNameSnapshot: bill.outletNameSnapshot,
            outletAddressSnapshot: bill.outletAddressSnapshot,
            lines: {
              create: [
                {
                  tenantId,
                  lineType: BillLineType.ITEM,
                  description: `Equal Split (${i + 1}/${splitCount}) Share`,
                  quantity: 1,
                  unitAmountPaise: share.subtotalPaise,
                  lineAmountPaise: share.subtotalPaise,
                  guestIndex: i,
                },
                ...(share.serviceChargePaise > 0
                  ? [
                      {
                        tenantId,
                        lineType: BillLineType.SERVICE_CHARGE,
                        description: `Service Charge (${i + 1}/${splitCount})`,
                        quantity: 1,
                        unitAmountPaise: share.serviceChargePaise,
                        lineAmountPaise: share.serviceChargePaise,
                      },
                    ]
                  : []),
                ...(share.cgstPaise > 0
                  ? [
                      {
                        tenantId,
                        lineType: BillLineType.CGST,
                        description: `CGST Share (${i + 1}/${splitCount})`,
                        quantity: 1,
                        unitAmountPaise: share.cgstPaise,
                        lineAmountPaise: share.cgstPaise,
                      },
                      {
                        tenantId,
                        lineType: BillLineType.SGST,
                        description: `SGST Share (${i + 1}/${splitCount})`,
                        quantity: 1,
                        unitAmountPaise: share.sgstPaise,
                        lineAmountPaise: share.sgstPaise,
                      },
                    ]
                  : []),
              ],
            },
          },
        });

        createdChildBills.push(childBill);
      }

      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: staffMembershipId,
          actorRole: 'STAFF',
          action: 'BILL_SPLIT_EQUAL',
          entityType: 'Bill',
          entityId: bill.id,
          afterJson: {
            parentBillId: bill.id,
            splitCount,
            childBillIds: createdChildBills.map((b) => b.id),
          },
        },
      });

      return createdChildBills;
    });

    this.realtime.emitToOutlet(outletId, 'bill.split', {
      parentBillId: bill.id,
      splitType: PrismaSplitType.EQUAL_SPLIT,
      childBills: childBills.map((cb) => ({
        id: cb.id,
        billNumber: cb.billNumber,
        totalPaise: cb.totalPaise,
      })),
    });

    this.logger.log(`Bill ${bill.billNumber} split equally into ${splitCount} child bills`);

    return {
      parentBillId: bill.id,
      splitType: PrismaSplitType.EQUAL_SPLIT,
      childBills: childBills.map((cb) => ({
        id: cb.id,
        billNumber: cb.billNumber,
        splitShareIndex: cb.splitShareIndex ?? 0,
        splitTotalShares: splitCount,
        subtotalPaise: cb.subtotalPaise,
        discountPaise: cb.discountPaise,
        serviceChargePaise: cb.serviceChargePaise,
        cgstPaise: cb.cgstPaise,
        sgstPaise: cb.sgstPaise,
        roundOffPaise: cb.roundOffPaise,
        totalPaise: cb.totalPaise,
        duePaise: cb.totalPaise,
        status: cb.status,
      })),
    };
  }

  /**
   * Splits an open bill item-by-item across N separate customer sub-bills.
   */
  async itemSplitBill(params: {
    tenantId: string;
    outletId: string;
    billId: string;
    splitCount: number;
    assignments: ItemSplitAssignmentDto[];
    staffMembershipId: string;
  }) {
    const { tenantId, outletId, billId, splitCount, assignments, staffMembershipId } = params;

    const bill = await this.prisma.bill.findFirst({
      where: { id: billId, tenantId, outletId },
      include: { lines: true, outlet: true },
    });

    if (!bill) {
      throw new NotFoundException({
        code: ErrorCode.BILL_NOT_FOUND,
        message: 'Bill not found.',
      });
    }

    if (bill.status !== PrismaBillStatus.OPEN) {
      throw new BadRequestException({
        code: ErrorCode.CONFLICT,
        message: 'Only OPEN bills can be split.',
      });
    }

    const itemLines = bill.lines.filter((l) => l.lineType === BillLineType.ITEM && l.orderItemId);
    const itemInputs = assignments.map((a) => {
      const line = itemLines.find((l) => l.orderItemId === a.orderItemId);
      if (!line) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_ERROR,
          message: `Item line for orderItemId ${a.orderItemId} not found on bill.`,
        });
      }
      return {
        orderItemId: a.orderItemId,
        description: line.description,
        unitAmountPaise: line.unitAmountPaise,
        quantity: a.quantity,
        lineAmountPaise: line.unitAmountPaise * a.quantity,
        billIndex: a.billIndex,
      };
    });

    const splitCalculations = calculateItemSplitBills({
      splitCount,
      items: itemInputs,
      gstRateBps: bill.gstRateBps,
      taxMode: bill.taxMode as unknown as TaxMode,
      totalDiscountPaise: bill.discountPaise,
      serviceChargeRateBps: bill.serviceChargeRateBps,
      serviceChargeOptOut: bill.serviceChargeOptOut,
      roundOffEnabled: true,
    });

    const childBills = await this.prisma.$transaction(async (tx) => {
      await tx.bill.update({
        where: { id: bill.id },
        data: {
          splitType: PrismaSplitType.ITEM_SPLIT,
          splitTotalShares: splitCount,
        },
      });

      const outlet = await tx.outlet.update({
        where: { id: outletId },
        data: { invoiceSeq: { increment: splitCount } },
        select: { invoiceSeq: true },
      });

      const startSeq = outlet.invoiceSeq - splitCount + 1;
      const createdChildBills = [];

      for (let i = 0; i < splitCount; i++) {
        const split = splitCalculations[i]!;
        const billNumber = formatSequentialBillNumber(startSeq + i);

        const childBill = await tx.bill.create({
          data: {
            tenantId,
            outletId,
            sessionId: bill.sessionId,
            billNumber,
            status: PrismaBillStatus.OPEN,
            orderType: bill.orderType,
            parentBillId: bill.id,
            splitType: PrismaSplitType.ITEM_SPLIT,
            splitShareIndex: i,
            splitTotalShares: splitCount,
            subtotalPaise: split.itemsSubtotalPaise,
            discountPaise: split.discountPaise,
            taxMode: bill.taxMode,
            gstRateBps: bill.gstRateBps,
            cgstPaise: split.cgstPaise,
            sgstPaise: split.sgstPaise,
            serviceChargeRateBps: split.serviceChargeRateBps,
            serviceChargePaise: split.serviceChargePaise,
            serviceChargeOptOut: split.serviceChargeOptOut,
            roundOffPaise: split.roundOffPaise,
            totalPaise: split.totalPaise,
            gstinSnapshot: bill.gstinSnapshot,
            outletNameSnapshot: bill.outletNameSnapshot,
            outletAddressSnapshot: bill.outletAddressSnapshot,
            lines: {
              create: [
                ...split.items.map((it) => ({
                  tenantId,
                  orderItemId: it.orderItemId,
                  lineType: BillLineType.ITEM,
                  description: it.description,
                  quantity: it.quantity,
                  unitAmountPaise: it.unitAmountPaise,
                  lineAmountPaise: it.lineAmountPaise,
                  guestIndex: i,
                })),
                ...(split.serviceChargePaise > 0
                  ? [
                      {
                        tenantId,
                        lineType: BillLineType.SERVICE_CHARGE,
                        description: `Service Charge (${i + 1}/${splitCount})`,
                        quantity: 1,
                        unitAmountPaise: split.serviceChargePaise,
                        lineAmountPaise: split.serviceChargePaise,
                      },
                    ]
                  : []),
                ...(split.cgstPaise > 0
                  ? [
                      {
                        tenantId,
                        lineType: BillLineType.CGST,
                        description: `CGST Share (${i + 1}/${splitCount})`,
                        quantity: 1,
                        unitAmountPaise: split.cgstPaise,
                        lineAmountPaise: split.cgstPaise,
                      },
                      {
                        tenantId,
                        lineType: BillLineType.SGST,
                        description: `SGST Share (${i + 1}/${splitCount})`,
                        quantity: 1,
                        unitAmountPaise: split.sgstPaise,
                        lineAmountPaise: split.sgstPaise,
                      },
                    ]
                  : []),
              ],
            },
          },
        });

        createdChildBills.push(childBill);
      }

      await tx.auditLog.create({
        data: {
          tenantId,
          actorUserId: staffMembershipId,
          actorRole: 'STAFF',
          action: 'BILL_SPLIT_ITEM',
          entityType: 'Bill',
          entityId: bill.id,
          afterJson: {
            parentBillId: bill.id,
            splitCount,
            childBillIds: createdChildBills.map((b) => b.id),
          },
        },
      });

      return createdChildBills;
    });

    this.logger.log(`Bill ${bill.billNumber} item-split into ${splitCount} child bills`);

    return {
      parentBillId: bill.id,
      splitType: PrismaSplitType.ITEM_SPLIT,
      childBills: childBills.map((cb) => ({
        id: cb.id,
        billNumber: cb.billNumber,
        splitShareIndex: cb.splitShareIndex ?? 0,
        splitTotalShares: splitCount,
        subtotalPaise: cb.subtotalPaise,
        discountPaise: cb.discountPaise,
        serviceChargePaise: cb.serviceChargePaise,
        cgstPaise: cb.cgstPaise,
        sgstPaise: cb.sgstPaise,
        roundOffPaise: cb.roundOffPaise,
        totalPaise: cb.totalPaise,
        duePaise: cb.totalPaise,
        status: cb.status,
      })),
    };
  }
}
