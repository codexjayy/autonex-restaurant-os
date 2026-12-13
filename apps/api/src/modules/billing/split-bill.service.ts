import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../common/realtime/realtime-events.service';
import {
  BillLineType,
  BillStatus as PrismaBillStatus,
  Prisma,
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

  private async withTenantTx<T>(
    tenantId: string,
    fn: (tx: Prisma.TransactionClient, inTxAlready: boolean) => Promise<T>,
  ): Promise<T> {
    const maybeService = this.prisma as unknown as {
      runInTenantTx?: <R>(
        cb: (tx: Prisma.TransactionClient) => Promise<R>,
        tid: string,
      ) => Promise<R>;
    };
    if (typeof maybeService.runInTenantTx === 'function') {
      return maybeService.runInTenantTx((tx) => fn(tx, true), tenantId);
    }
    return fn(this.prisma as unknown as Prisma.TransactionClient, false);
  }

  /**
   * Splits an open bill into N equal shares using exact integer paise arithmetic.
   */
  async equalSplitBill(params: {
    tenantId: string;
    outletId: string;
    billId: string;
    splitCount: number;
    staffMembershipId: string;
    actorUserId?: string;
    actorRole?: string;
  }) {
    const { tenantId, outletId, billId, splitCount, staffMembershipId, actorUserId, actorRole } =
      params;

    if (!Number.isInteger(splitCount) || splitCount < 2 || splitCount > 20) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Split count must be between 2 and 20.',
      });
    }

    const { bill, childBills } = await this.withTenantTx(
      tenantId,
      async (scopedDb, inTxAlready) => {
        if (inTxAlready && typeof (scopedDb as { $queryRaw?: unknown }).$queryRaw === 'function') {
          await scopedDb.$queryRaw(
            Prisma.sql`SELECT id FROM bills WHERE id = ${billId}::uuid FOR UPDATE`,
          );
        }
        const foundBill = await scopedDb.bill.findFirst({
          where: { id: billId, tenantId, outletId },
          include: {
            lines: true,
            outlet: true,
            session: { include: { table: true } },
          },
        });

        if (!foundBill) {
          throw new NotFoundException({
            code: ErrorCode.BILL_NOT_FOUND,
            message: 'Bill not found.',
          });
        }

        if (foundBill.status !== PrismaBillStatus.OPEN) {
          throw new BadRequestException({
            code: ErrorCode.CONFLICT,
            message: `Cannot split a bill with status ${foundBill.status}. Only OPEN bills can be split.`,
          });
        }

        if (foundBill.parentBillId) {
          throw new BadRequestException({
            code: ErrorCode.CONFLICT,
            message: 'Cannot split an already split sub-bill.',
          });
        }

        if (foundBill.splitType && foundBill.splitType !== PrismaSplitType.NONE) {
          throw new BadRequestException({
            code: ErrorCode.CONFLICT,
            message: 'This bill has already been split.',
          });
        }

        const shares = calculateEqualSplitBills({
          subtotalPaise: foundBill.subtotalPaise,
          discountPaise: foundBill.discountPaise,
          serviceChargePaise: foundBill.serviceChargePaise,
          cgstPaise: foundBill.cgstPaise,
          sgstPaise: foundBill.sgstPaise,
          deliveryChargePaise: foundBill.deliveryChargePaise,
          tipPaise: foundBill.tipPaise,
          totalPaise: foundBill.totalPaise,
          splitCount,
        });

        const writeEqualSplit = async (tx: Prisma.TransactionClient) => {
          await tx.bill.update({
            where: { id: foundBill.id },
            data: {
              splitType: PrismaSplitType.EQUAL_SPLIT,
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
            const share = shares[i]!;
            const billNumber = formatSequentialBillNumber(startSeq + i);

            const childBill = await tx.bill.create({
              data: {
                tenantId,
                outletId,
                sessionId: foundBill.sessionId,
                billNumber,
                status: PrismaBillStatus.OPEN,
                orderType: foundBill.orderType,
                parentBillId: foundBill.id,
                splitType: PrismaSplitType.EQUAL_SPLIT,
                splitShareIndex: i,
                splitTotalShares: splitCount,
                subtotalPaise: share.subtotalPaise,
                discountPaise: share.discountPaise,
                discountReason: foundBill.discountReason,
                taxMode: foundBill.taxMode,
                gstRateBps: foundBill.gstRateBps,
                cgstPaise: share.cgstPaise,
                sgstPaise: share.sgstPaise,
                serviceChargeRateBps: foundBill.serviceChargeRateBps,
                serviceChargePaise: share.serviceChargePaise,
                serviceChargeOptOut: foundBill.serviceChargeOptOut,
                deliveryChargePaise: share.deliveryChargePaise,
                tipPaise: share.tipPaise,
                totalPaise: share.totalPaise,
                gstinSnapshot: foundBill.gstinSnapshot,
                outletNameSnapshot: foundBill.outletNameSnapshot,
                outletAddressSnapshot: foundBill.outletAddressSnapshot,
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
              actorUserId: actorUserId ?? staffMembershipId,
              actorRole: actorRole ?? 'STAFF',
              action: 'BILL_SPLIT_EQUAL',
              entityType: 'Bill',
              entityId: foundBill.id,
              afterJson: {
                parentBillId: foundBill.id,
                splitCount,
                childBillIds: createdChildBills.map((b) => b.id),
              },
            },
          });

          return createdChildBills;
        };

        const created = inTxAlready
          ? await writeEqualSplit(scopedDb)
          : await this.prisma.$transaction(writeEqualSplit);

        return { bill: foundBill, childBills: created };
      },
    );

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
    actorUserId?: string;
    actorRole?: string;
  }) {
    const {
      tenantId,
      outletId,
      billId,
      splitCount,
      assignments,
      staffMembershipId,
      actorUserId,
      actorRole,
    } = params;

    if (!Number.isInteger(splitCount) || splitCount < 2 || splitCount > 20) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Split count must be between 2 and 20.',
      });
    }
    if (!Array.isArray(assignments) || assignments.length === 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'At least one item assignment is required.',
      });
    }

    const { bill, childBills } = await this.withTenantTx(
      tenantId,
      async (scopedDb, inTxAlready) => {
        if (inTxAlready && typeof (scopedDb as { $queryRaw?: unknown }).$queryRaw === 'function') {
          await scopedDb.$queryRaw(
            Prisma.sql`SELECT id FROM bills WHERE id = ${billId}::uuid FOR UPDATE`,
          );
        }
        const foundBill = await scopedDb.bill.findFirst({
          where: { id: billId, tenantId, outletId },
          include: { lines: true, outlet: true },
        });

        if (!foundBill) {
          throw new NotFoundException({
            code: ErrorCode.BILL_NOT_FOUND,
            message: 'Bill not found.',
          });
        }

        if (foundBill.status !== PrismaBillStatus.OPEN) {
          throw new BadRequestException({
            code: ErrorCode.CONFLICT,
            message: 'Only OPEN bills can be split.',
          });
        }

        if (foundBill.parentBillId) {
          throw new BadRequestException({
            code: ErrorCode.CONFLICT,
            message: 'Cannot split an already split sub-bill.',
          });
        }

        if (foundBill.splitType && foundBill.splitType !== PrismaSplitType.NONE) {
          throw new BadRequestException({
            code: ErrorCode.CONFLICT,
            message: 'This bill has already been split.',
          });
        }

        const itemLines = foundBill.lines.filter(
          (l) => l.lineType === BillLineType.ITEM && l.orderItemId,
        );
        const expectedQtyByOrderItemId = new Map<string, number>();
        const lineByOrderItemId = new Map<string, (typeof itemLines)[number]>();
        for (const line of itemLines) {
          if (!line.orderItemId) continue;
          lineByOrderItemId.set(line.orderItemId, line);
          expectedQtyByOrderItemId.set(
            line.orderItemId,
            (expectedQtyByOrderItemId.get(line.orderItemId) ?? 0) + line.quantity,
          );
        }

        const assignedQtyByOrderItemId = new Map<string, number>();
        const itemInputs = assignments.map((a) => {
          if (!Number.isInteger(a.billIndex) || a.billIndex < 0 || a.billIndex >= splitCount) {
            throw new BadRequestException({
              code: ErrorCode.VALIDATION_ERROR,
              message: `billIndex must be an integer between 0 and ${splitCount - 1}.`,
            });
          }
          if (!Number.isInteger(a.quantity) || a.quantity < 1) {
            throw new BadRequestException({
              code: ErrorCode.VALIDATION_ERROR,
              message: `Assigned quantity for orderItemId ${a.orderItemId} must be a positive integer.`,
            });
          }
          const line = lineByOrderItemId.get(a.orderItemId);
          if (!line) {
            throw new BadRequestException({
              code: ErrorCode.VALIDATION_ERROR,
              message: `Item line for orderItemId ${a.orderItemId} not found on bill.`,
            });
          }
          assignedQtyByOrderItemId.set(
            a.orderItemId,
            (assignedQtyByOrderItemId.get(a.orderItemId) ?? 0) + a.quantity,
          );
          return {
            orderItemId: a.orderItemId,
            description: line.description,
            unitAmountPaise: line.unitAmountPaise,
            quantity: a.quantity,
            lineAmountPaise: line.unitAmountPaise * a.quantity,
            billIndex: a.billIndex,
          };
        });

        for (const [orderItemId, expectedQty] of expectedQtyByOrderItemId.entries()) {
          const assignedQty = assignedQtyByOrderItemId.get(orderItemId) ?? 0;
          if (assignedQty !== expectedQty) {
            throw new BadRequestException({
              code: ErrorCode.VALIDATION_ERROR,
              message: `Item split assignments for ${orderItemId} cover quantity ${assignedQty}, expected ${expectedQty}.`,
            });
          }
        }

        const roundOffEnabled =
          (foundBill as { outlet?: { roundOffEnabled?: boolean } | null }).outlet
            ?.roundOffEnabled ?? foundBill.roundOffPaise !== 0;

        const splitCalculations = calculateItemSplitBills({
          splitCount,
          items: itemInputs,
          gstRateBps: foundBill.gstRateBps,
          taxMode: foundBill.taxMode as unknown as TaxMode,
          totalDiscountPaise: foundBill.discountPaise,
          serviceChargeRateBps: foundBill.serviceChargeRateBps,
          serviceChargeOptOut: foundBill.serviceChargeOptOut,
          roundOffEnabled,
        });

        // Reconcile any +/- integer rounding variance onto the final share so
        // SUM(child.totalPaise) === parent.totalPaise holds to the exact paisa.
        const childTotalSum = splitCalculations.reduce((acc, s) => acc + s.totalPaise, 0);
        const totalDiffPaise = foundBill.totalPaise - childTotalSum;
        if (totalDiffPaise !== 0 && splitCalculations.length > 0) {
          const lastShare = splitCalculations[splitCalculations.length - 1]!;
          lastShare.roundOffPaise += totalDiffPaise;
          lastShare.totalPaise += totalDiffPaise;
        }

        const writeItemSplit = async (tx: Prisma.TransactionClient) => {
          await tx.bill.update({
            where: { id: foundBill.id },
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
                sessionId: foundBill.sessionId,
                billNumber,
                status: PrismaBillStatus.OPEN,
                orderType: foundBill.orderType,
                parentBillId: foundBill.id,
                splitType: PrismaSplitType.ITEM_SPLIT,
                splitShareIndex: i,
                splitTotalShares: splitCount,
                subtotalPaise: split.itemsSubtotalPaise,
                discountPaise: split.discountPaise,
                taxMode: foundBill.taxMode,
                gstRateBps: foundBill.gstRateBps,
                cgstPaise: split.cgstPaise,
                sgstPaise: split.sgstPaise,
                serviceChargeRateBps: split.serviceChargeRateBps,
                serviceChargePaise: split.serviceChargePaise,
                serviceChargeOptOut: split.serviceChargeOptOut,
                roundOffPaise: split.roundOffPaise,
                totalPaise: split.totalPaise,
                gstinSnapshot: foundBill.gstinSnapshot,
                outletNameSnapshot: foundBill.outletNameSnapshot,
                outletAddressSnapshot: foundBill.outletAddressSnapshot,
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
              actorUserId: actorUserId ?? staffMembershipId,
              actorRole: actorRole ?? 'STAFF',
              action: 'BILL_SPLIT_ITEM',
              entityType: 'Bill',
              entityId: foundBill.id,
              afterJson: {
                parentBillId: foundBill.id,
                splitCount,
                childBillIds: createdChildBills.map((b) => b.id),
              },
            },
          });

          return createdChildBills;
        };

        const created = inTxAlready
          ? await writeItemSplit(scopedDb)
          : await this.prisma.$transaction(writeItemSplit);

        return { bill: foundBill, childBills: created };
      },
    );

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
