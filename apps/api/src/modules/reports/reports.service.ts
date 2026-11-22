import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import {
  BillLineType,
  BillStatus,
  CashMovementType,
  ErrorCode,
  PaymentMethod,
  PaymentStatus,
  StaffRole,
  calculateAverageOrderValuePaise,
  calculateGrossSalesPaise,
  calculateNetSalesPaise,
  computeGstRateBreakdown,
  formatInrFromPaise,
  getBusinessDateRange,
  getBusinessDateStr,
  FINANCIAL_DEFINITIONS,
} from '@autonex/shared';
import {
  CashDrawerReconciliationReportDto,
  DailySalesRowDto,
  DiscountsRefundsReportDto,
  GstTaxReportDto,
  HourlyReportDto,
  ItemPerformanceReportDto,
  ItemSalesRowDto,
  OutletSalesRowDto,
  OwnerOverviewReportDto,
  PaymentMethodSalesRowDto,
  ReportPeriodDto,
  SalesReportDto,
} from '@autonex/types';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { ReportQueryDto } from './dto/reports.dto';

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolves the target tenant, outlet scope, timezone, and date range.
   */
  private async resolveReportContext(principal: AuthenticatedPrincipal, query: ReportQueryDto) {
    const tenantId = principal.tenantId;
    if (!tenantId) {
      throw new ForbiddenException({
        code: ErrorCode.UNAUTHORIZED,
        message: 'No tenant context found',
      });
    }

    // Role check: Only Owner, Manager, or Super Admin can view executive business reports
    const isOwnerOrManager =
      principal.role === StaffRole.OWNER ||
      principal.role === StaffRole.MANAGER ||
      principal.isSuperAdmin;

    if (!isOwnerOrManager) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'Access restricted to restaurant owners and managers',
      });
    }

    // Outlet scope resolution:
    // If user is a MANAGER tied to a single outlet, enforce that outlet
    let targetOutletId: string | undefined = query.outletId;
    if (principal.role === StaffRole.MANAGER && principal.outletId) {
      if (query.outletId && query.outletId !== principal.outletId) {
        throw new ForbiddenException({
          code: ErrorCode.FORBIDDEN,
          message: 'Managers may only access reports for their assigned outlet',
        });
      }
      targetOutletId = principal.outletId;
    }

    // Fetch tenant and outlet details for metadata & timezone
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true },
    });

    let outletName = 'All Outlets';
    let timezone = 'Asia/Kolkata';

    if (targetOutletId) {
      const outlet = await this.prisma.outlet.findFirst({
        where: { id: targetOutletId, tenantId },
        select: { name: true, timezone: true },
      });
      if (outlet) {
        outletName = outlet.name;
        timezone = outlet.timezone || 'Asia/Kolkata';
      }
    }

    const dateRange = getBusinessDateRange(
      query.preset || 'today',
      query.from,
      query.to,
      new Date(),
      timezone,
    );

    const period: ReportPeriodDto = {
      preset: query.preset || 'today',
      from: dateRange.from.toISOString(),
      to: dateRange.to.toISOString(),
      timezone,
    };

    return {
      tenantId,
      tenantName: tenant?.name || 'Restaurant',
      outletId: targetOutletId,
      outletName,
      timezone,
      dateRange,
      period,
    };
  }

  // ==========================================================================
  // 1. OWNER OVERVIEW DASHBOARD
  // ==========================================================================

  async getOwnerOverview(
    principal: AuthenticatedPrincipal,
    query: ReportQueryDto,
  ): Promise<OwnerOverviewReportDto> {
    const ctx = await this.resolveReportContext(principal, query);

    return this.prisma.runInTenantTx(async (tx) => {
      // Find all paid/settled bills in date range
      const billWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        status: { in: [BillStatus.PAID, BillStatus.PARTIALLY_PAID] },
        paidAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        billWhere.outletId = ctx.outletId;
      }

      const bills = await tx.bill.findMany({
        where: billWhere as any,
        select: {
          id: true,
          subtotalPaise: true,
          discountPaise: true,
          refundedPaise: true,
          totalPaise: true,
          paidPaise: true,
          couponId: true,
          cgstPaise: true,
          sgstPaise: true,
          taxMode: true,
        },
      });

      // Find successful payment attempts in date range
      const paymentWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        status: PaymentStatus.SUCCEEDED,
        completedAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        paymentWhere.outletId = ctx.outletId;
      }

      const payments = await tx.paymentAttempt.findMany({
        where: paymentWhere as any,
        select: {
          method: true,
          amountPaise: true,
        },
      });

      // Coupon redemptions in range
      const couponRedemptions = await tx.couponRedemption.findMany({
        where: {
          tenantId: ctx.tenantId,
          redeemedAt: {
            gte: ctx.dateRange.from,
            lte: ctx.dateRange.to,
          },
        },
        select: { discountPaise: true },
      });

      const grossSalesPaise = calculateGrossSalesPaise(bills);
      const discountsPaise = bills.reduce((acc, b) => acc + (b.discountPaise || 0), 0);
      const couponDiscountsPaise = couponRedemptions.reduce(
        (acc, c) => acc + (c.discountPaise || 0),
        0,
      );
      const refundsPaise = bills.reduce((acc, b) => acc + (b.refundedPaise || 0), 0);
      const netSalesPaise = calculateNetSalesPaise(grossSalesPaise, discountsPaise, refundsPaise);
      const totalOrdersCount = bills.length;
      const averageOrderValuePaise = calculateAverageOrderValuePaise(
        grossSalesPaise,
        totalOrdersCount,
      );

      // Payment breakdowns
      let cashPaise = 0;
      let upiPaise = 0;
      let cardPaise = 0;
      let otherPaise = 0;

      for (const p of payments) {
        if (p.method === PaymentMethod.CASH) {
          cashPaise += p.amountPaise;
        } else if (
          p.method === PaymentMethod.UPI_GATEWAY ||
          p.method === PaymentMethod.UPI_MANUAL
        ) {
          upiPaise += p.amountPaise;
        } else if (p.method === PaymentMethod.CARD) {
          cardPaise += p.amountPaise;
        } else {
          otherPaise += p.amountPaise;
        }
      }

      const totalCollectedPaise = cashPaise + upiPaise + cardPaise + otherPaise;
      const pendingPaise = bills.reduce((acc, b) => {
        const remaining = (b.totalPaise || 0) - (b.paidPaise || 0);
        return acc + Math.max(0, remaining);
      }, 0);

      // Tax summary
      let taxablePaise = 0;
      let cgstPaise = 0;
      let sgstPaise = 0;

      for (const b of bills) {
        cgstPaise += b.cgstPaise || 0;
        sgstPaise += b.sgstPaise || 0;
        const billTaxable =
          b.taxMode === 'INCLUSIVE'
            ? Math.max(0, (b.totalPaise || 0) - (b.cgstPaise || 0) - (b.sgstPaise || 0))
            : Math.max(0, (b.subtotalPaise || 0) - (b.discountPaise || 0));
        taxablePaise += billTaxable;
      }

      return {
        period: ctx.period,
        grossSalesPaise,
        discountsPaise,
        couponDiscountsPaise,
        refundsPaise,
        netSalesPaise,
        totalOrdersCount,
        averageOrderValuePaise,
        paymentBreakdown: {
          cashPaise,
          upiPaise,
          cardPaise,
          otherPaise,
          totalCollectedPaise,
          pendingPaise,
        },
        taxSummary: {
          taxablePaise,
          cgstPaise,
          sgstPaise,
          totalTaxPaise: cgstPaise + sgstPaise,
        },
        explanations: {
          grossSales: FINANCIAL_DEFINITIONS.grossSales,
          discounts: FINANCIAL_DEFINITIONS.discounts,
          refunds: FINANCIAL_DEFINITIONS.refunds,
          netSales: FINANCIAL_DEFINITIONS.netSales,
          profitDisclaimer: FINANCIAL_DEFINITIONS.profitDisclaimer,
        },
      };
    }, ctx.tenantId);
  }

  // ==========================================================================
  // 2. SALES REPORTS (Daily, Outlet, Order Type, Payment Method)
  // ==========================================================================

  async getSalesReport(
    principal: AuthenticatedPrincipal,
    query: ReportQueryDto,
  ): Promise<SalesReportDto> {
    const ctx = await this.resolveReportContext(principal, query);

    return this.prisma.runInTenantTx(async (tx) => {
      const billWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        status: { in: [BillStatus.PAID, BillStatus.PARTIALLY_PAID] },
        paidAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        billWhere.outletId = ctx.outletId;
      }

      const bills = await tx.bill.findMany({
        where: billWhere as any,
        include: {
          outlet: { select: { id: true, name: true } },
        },
      });

      // 1. Daily sales aggregation
      const dailyMap = new Map<string, DailySalesRowDto>();

      for (const bill of bills) {
        const dateKey = getBusinessDateStr(bill.paidAt || bill.createdAt, ctx.timezone);
        let row = dailyMap.get(dateKey);
        if (!row) {
          row = {
            date: dateKey,
            ordersCount: 0,
            grossSalesPaise: 0,
            discountsPaise: 0,
            refundsPaise: 0,
            netSalesPaise: 0,
            taxPaise: 0,
          };
          dailyMap.set(dateKey, row);
        }
        row.ordersCount += 1;
        row.grossSalesPaise += bill.subtotalPaise || 0;
        row.discountsPaise += bill.discountPaise || 0;
        row.refundsPaise += bill.refundedPaise || 0;
        row.taxPaise += (bill.cgstPaise || 0) + (bill.sgstPaise || 0);
      }

      // Recompute net sales for each day
      for (const row of dailyMap.values()) {
        row.netSalesPaise = calculateNetSalesPaise(
          row.grossSalesPaise,
          row.discountsPaise,
          row.refundsPaise,
        );
      }

      const dailySales = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

      // 2. Sales by Outlet
      const outletMap = new Map<string, OutletSalesRowDto>();
      let totalGrossAllOutlets = 0;

      for (const bill of bills) {
        const outId = bill.outletId;
        const outName = bill.outlet?.name || 'Main Branch';
        let row = outletMap.get(outId);
        if (!row) {
          row = {
            outletId: outId,
            outletName: outName,
            ordersCount: 0,
            grossSalesPaise: 0,
            netSalesPaise: 0,
            percentageBps: 0,
          };
          outletMap.set(outId, row);
        }
        row.ordersCount += 1;
        row.grossSalesPaise += bill.subtotalPaise || 0;
        row.netSalesPaise += calculateNetSalesPaise(
          bill.subtotalPaise || 0,
          bill.discountPaise || 0,
          bill.refundedPaise || 0,
        );
        totalGrossAllOutlets += bill.subtotalPaise || 0;
      }

      for (const row of outletMap.values()) {
        row.percentageBps =
          totalGrossAllOutlets > 0
            ? Math.round((row.grossSalesPaise * 10000) / totalGrossAllOutlets)
            : 0;
      }
      const byOutlet = Array.from(outletMap.values()).sort(
        (a, b) => b.grossSalesPaise - a.grossSalesPaise,
      );

      // 3. Sales by Order Type
      const orderWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        createdAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        orderWhere.outletId = ctx.outletId;
      }

      const orders = await tx.order.findMany({
        where: orderWhere as any,
        select: {
          source: true,
          items: { select: { lineTotalPaise: true } },
        },
      });

      const orderTypeMap = new Map<string, { ordersCount: number; totalPaise: number }>();
      let totalOrdersPaise = 0;

      for (const o of orders) {
        const src = (o.source as string) || 'POS_DESKTOP';
        const sumOrder = o.items.reduce(
          (acc: number, it: { lineTotalPaise: number }) => acc + (it.lineTotalPaise || 0),
          0,
        );
        let existing = orderTypeMap.get(src);
        if (!existing) {
          existing = { ordersCount: 0, totalPaise: 0 };
          orderTypeMap.set(src, existing);
        }
        existing.ordersCount += 1;
        existing.totalPaise += sumOrder;
        totalOrdersPaise += sumOrder;
      }

      const byOrderType = Array.from(orderTypeMap.entries()).map(([src, val]) => ({
        orderSource: src,
        ordersCount: val.ordersCount,
        totalPaise: val.totalPaise,
        percentageBps:
          totalOrdersPaise > 0 ? Math.round((val.totalPaise * 10000) / totalOrdersPaise) : 0,
      }));

      // 4. Sales by Payment Method
      const paymentWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        status: PaymentStatus.SUCCEEDED,
        completedAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        paymentWhere.outletId = ctx.outletId;
      }

      const payments = await tx.paymentAttempt.findMany({
        where: paymentWhere as any,
        select: { method: true, amountPaise: true },
      });

      const paymentMap = new Map<string, { count: number; amountPaise: number }>();
      let totalPaymentPaise = 0;

      for (const p of payments) {
        const m = p.method || 'OTHER';
        let existing = paymentMap.get(m);
        if (!existing) {
          existing = { count: 0, amountPaise: 0 };
          paymentMap.set(m, existing);
        }
        existing.count += 1;
        existing.amountPaise += p.amountPaise || 0;
        totalPaymentPaise += p.amountPaise || 0;
      }

      const methodLabels: Record<string, string> = {
        CASH: 'Cash',
        UPI_GATEWAY: 'UPI (QR / App)',
        UPI_MANUAL: 'UPI (Direct Store QR)',
        CARD: 'Credit / Debit Card',
        OTHER: 'Other / Custom',
      };

      const byPaymentMethod: PaymentMethodSalesRowDto[] = Array.from(paymentMap.entries())
        .map(([method, val]) => ({
          method,
          label: methodLabels[method] || method,
          count: val.count,
          amountPaise: val.amountPaise,
          percentageBps:
            totalPaymentPaise > 0 ? Math.round((val.amountPaise * 10000) / totalPaymentPaise) : 0,
        }))
        .sort((a, b) => b.amountPaise - a.amountPaise);

      // Totals
      const totalOrders = bills.length;
      const totalGrossSalesPaise = calculateGrossSalesPaise(bills);
      const totalDiscountsPaise = bills.reduce((acc, b) => acc + (b.discountPaise || 0), 0);
      const totalRefundsPaise = bills.reduce((acc, b) => acc + (b.refundedPaise || 0), 0);
      const totalNetSalesPaise = calculateNetSalesPaise(
        totalGrossSalesPaise,
        totalDiscountsPaise,
        totalRefundsPaise,
      );

      return {
        period: ctx.period,
        dailySales,
        byOutlet,
        byOrderType,
        byPaymentMethod,
        totals: {
          totalOrders,
          totalGrossSalesPaise,
          totalNetSalesPaise,
          totalDiscountsPaise,
        },
      };
    }, ctx.tenantId);
  }

  // ==========================================================================
  // 3. ITEM & CATEGORY PERFORMANCE
  // ==========================================================================

  async getItemPerformanceReport(
    principal: AuthenticatedPrincipal,
    query: ReportQueryDto,
  ): Promise<ItemPerformanceReportDto> {
    const ctx = await this.resolveReportContext(principal, query);

    return this.prisma.runInTenantTx(async (tx) => {
      // Find bill lines for paid bills in range
      const billWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        status: { in: [BillStatus.PAID, BillStatus.PARTIALLY_PAID] },
        paidAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        billWhere.outletId = ctx.outletId;
      }

      const billLines = await tx.billLine.findMany({
        where: {
          tenantId: ctx.tenantId,
          lineType: BillLineType.ITEM,
          bill: billWhere as any,
        },
        include: {
          orderItem: {
            include: {
              menuItem: {
                include: {
                  category: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
      });

      // Aggregate sales by item snapshot
      const itemMap = new Map<
        string,
        {
          menuItemId: string | null;
          name: string;
          categoryName: string;
          quantitySold: number;
          totalSalesPaise: number;
          currentPricePaise: number;
        }
      >();

      const categoryMap = new Map<
        string,
        {
          categoryId: string | null;
          categoryName: string;
          quantitySold: number;
          totalSalesPaise: number;
        }
      >();

      let totalItemsSold = 0;
      let totalItemSalesPaise = 0;

      for (const line of billLines) {
        const orderItem = line.orderItem;
        const menuItem = orderItem?.menuItem;
        const itemName =
          line.description || orderItem?.itemNameSnapshot || menuItem?.name || 'Custom Item';
        const catName = menuItem?.category?.name || 'General';
        const catId = menuItem?.category?.id || null;
        const currentPrice = menuItem?.basePricePaise ?? line.unitAmountPaise;
        const key = menuItem?.id || itemName;

        let itemRow = itemMap.get(key);
        if (!itemRow) {
          itemRow = {
            menuItemId: menuItem?.id || null,
            name: itemName,
            categoryName: catName,
            quantitySold: 0,
            totalSalesPaise: 0,
            currentPricePaise: currentPrice,
          };
          itemMap.set(key, itemRow);
        }
        itemRow.quantitySold += line.quantity || 0;
        itemRow.totalSalesPaise += line.lineAmountPaise || 0;

        totalItemsSold += line.quantity || 0;
        totalItemSalesPaise += line.lineAmountPaise || 0;

        // Category aggregation
        let catRow = categoryMap.get(catName);
        if (!catRow) {
          catRow = {
            categoryId: catId,
            categoryName: catName,
            quantitySold: 0,
            totalSalesPaise: 0,
          };
          categoryMap.set(catName, catRow);
        }
        catRow.quantitySold += line.quantity || 0;
        catRow.totalSalesPaise += line.lineAmountPaise || 0;
      }

      const allItems: ItemSalesRowDto[] = Array.from(itemMap.values()).map((row) => ({
        ...row,
        averageSellingPricePaise:
          row.quantitySold > 0 ? Math.round(row.totalSalesPaise / row.quantitySold) : 0,
      }));

      // Top selling: sorted by quantitySold desc
      const topSellingItems = [...allItems]
        .sort((a, b) => b.quantitySold - a.quantitySold)
        .slice(0, 10);

      // Slow selling: sorted by quantitySold asc (items with <= 5 sold)
      const slowSellingItems = [...allItems]
        .filter((i) => i.quantitySold <= 5)
        .sort((a, b) => a.quantitySold - b.quantitySold)
        .slice(0, 10);

      // Category breakdown
      const categorySales = Array.from(categoryMap.values())
        .map((cat) => ({
          categoryId: cat.categoryId,
          categoryName: cat.categoryName,
          quantitySold: cat.quantitySold,
          totalSalesPaise: cat.totalSalesPaise,
          percentageBps:
            totalItemSalesPaise > 0
              ? Math.round((cat.totalSalesPaise * 10000) / totalItemSalesPaise)
              : 0,
        }))
        .sort((a, b) => b.totalSalesPaise - a.totalSalesPaise);

      return {
        period: ctx.period,
        topSellingItems,
        slowSellingItems,
        categorySales,
        totalItemsSold,
        totalItemSalesPaise,
      };
    }, ctx.tenantId);
  }

  // ==========================================================================
  // 4. HOURLY BUSINESS ANALYSIS
  // ==========================================================================

  async getHourlyReport(
    principal: AuthenticatedPrincipal,
    query: ReportQueryDto,
  ): Promise<HourlyReportDto> {
    const ctx = await this.resolveReportContext(principal, query);

    return this.prisma.runInTenantTx(async (tx) => {
      const billWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        status: { in: [BillStatus.PAID, BillStatus.PARTIALLY_PAID] },
        paidAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        billWhere.outletId = ctx.outletId;
      }

      const bills = await tx.bill.findMany({
        where: billWhere as any,
        select: {
          paidAt: true,
          createdAt: true,
          totalPaise: true,
          subtotalPaise: true,
        },
      });

      // 24 buckets: 0 to 23
      const hourlyBuckets = Array.from({ length: 24 }, (_, h) => {
        const periodStr = h >= 12 ? 'PM' : 'AM';
        const displayHour = h % 12 === 0 ? 12 : h % 12;
        return {
          hour: h,
          label: `${displayHour}:00 ${periodStr}`,
          orderCount: 0,
          salesPaise: 0,
        };
      });

      // Weekday vs Weekend tracking
      let weekdayOrders = 0;
      let weekdaySalesPaise = 0;

      let weekendOrders = 0;
      let weekendSalesPaise = 0;

      for (const bill of bills) {
        const dt = bill.paidAt || bill.createdAt;
        let localHour = dt.getUTCHours();
        let dayOfWeek = dt.getUTCDay();

        try {
          const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: ctx.timezone,
            hour: 'numeric',
            hourCycle: 'h23',
            weekday: 'short',
          }).formatToParts(dt);

          const hPart = parts.find((p) => p.type === 'hour');
          if (hPart) {
            localHour = parseInt(hPart.value, 10);
          }
          const wPart = parts.find((p) => p.type === 'weekday');
          if (wPart?.value === 'Fri' || wPart?.value === 'Sat' || wPart?.value === 'Sun') {
            dayOfWeek = 6;
          } else {
            dayOfWeek = 1;
          }
        } catch {
          // Fallback to defaults if date parsing fails
        }

        if (localHour >= 0 && localHour < 24 && hourlyBuckets[localHour]) {
          hourlyBuckets[localHour]!.orderCount += 1;
          hourlyBuckets[localHour]!.salesPaise += bill.subtotalPaise || 0;
        }

        if (dayOfWeek === 0 || dayOfWeek === 5 || dayOfWeek === 6) {
          weekendOrders += 1;
          weekendSalesPaise += bill.subtotalPaise || 0;
        } else {
          weekdayOrders += 1;
          weekdaySalesPaise += bill.subtotalPaise || 0;
        }
      }

      // Filter to operating hours (11:00 AM to 11:00 PM)
      const operatingBuckets = hourlyBuckets.filter((b) => b.hour >= 11 && b.hour <= 23);
      const sortedBySales = [...operatingBuckets].sort((a, b) => b.salesPaise - a.salesPaise);

      const peakHours = sortedBySales.slice(0, 3);
      const quietHours = sortedBySales.slice(-3).reverse();

      return {
        period: ctx.period,
        hourlyBuckets,
        peakHours,
        quietHours,
        weekdayVsWeekend: {
          weekdayOrdersAvg: weekdayOrders,
          weekdaySalesAvgPaise: weekdaySalesPaise,
          weekendOrdersAvg: weekendOrders,
          weekendSalesAvgPaise: weekendSalesPaise,
        },
      };
    }, ctx.tenantId);
  }

  // ==========================================================================
  // 5. PAYMENT & CASH REPORTS (Cash Drawer Integration)
  // ==========================================================================

  async getCashDrawerReport(
    principal: AuthenticatedPrincipal,
    query: ReportQueryDto,
  ): Promise<CashDrawerReconciliationReportDto> {
    const ctx = await this.resolveReportContext(principal, query);

    return this.prisma.runInTenantTx(async (tx) => {
      const sessionWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        openedAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        sessionWhere.outletId = ctx.outletId;
      }

      const sessions = await tx.cashDrawerSession.findMany({
        where: sessionWhere as any,
        include: {
          movements: true,
        },
      });

      let totalOpeningFloatPaise = 0;
      let cashSalesPaise = 0;
      let cashAdditionsPaise = 0;
      let cashExpensesPaise = 0;
      let expectedCashPaise = 0;
      let actualCashPaise = 0;
      let variancePaise = 0;

      for (const s of sessions) {
        totalOpeningFloatPaise += s.openingFloatPaise || 0;
        expectedCashPaise += s.closingExpectedPaise || s.openingFloatPaise || 0;
        actualCashPaise += s.closingActualPaise || 0;
        variancePaise += s.variancePaise || 0;

        for (const m of s.movements) {
          switch (m.movementType) {
            case CashMovementType.SALE:
              cashSalesPaise += m.amountPaise;
              break;
            case CashMovementType.ADDITION:
              cashAdditionsPaise += m.amountPaise;
              break;
            case CashMovementType.EXPENSE:
            case CashMovementType.VENDOR_PAYOUT:
            case CashMovementType.WITHDRAWAL:
              cashExpensesPaise += m.amountPaise;
              break;
          }
        }
      }

      // Query non-cash payment attempts in range to audit against digital channels
      const paymentWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        status: PaymentStatus.SUCCEEDED,
        completedAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        paymentWhere.outletId = ctx.outletId;
      }

      const payments = await tx.paymentAttempt.findMany({
        where: paymentWhere as any,
        select: { method: true, amountPaise: true },
      });

      let upiSalesPaise = 0;
      let cardSalesPaise = 0;

      for (const p of payments) {
        if (p.method === PaymentMethod.UPI_GATEWAY || p.method === PaymentMethod.UPI_MANUAL) {
          upiSalesPaise += p.amountPaise;
        } else if (p.method === PaymentMethod.CARD) {
          cardSalesPaise += p.amountPaise;
        }
      }

      return {
        period: ctx.period,
        sessionsCount: sessions.length,
        totalOpeningFloatPaise,
        cashSalesPaise,
        cashAdditionsPaise,
        cashExpensesPaise,
        expectedCashPaise,
        actualCashPaise,
        variancePaise,
        upiSalesPaise,
        cardSalesPaise,
        nonCashAuditMessage:
          'Audit Rule: UPI and Card payments are direct digital bank credits and are NEVER counted as physical cash in the drawer.',
      };
    }, ctx.tenantId);
  }

  // ==========================================================================
  // 6. GST & TAX SUMMARY (Invoice Line Snapshots)
  // ==========================================================================

  async getGstTaxReport(
    principal: AuthenticatedPrincipal,
    query: ReportQueryDto,
  ): Promise<GstTaxReportDto> {
    const ctx = await this.resolveReportContext(principal, query);

    return this.prisma.runInTenantTx(async (tx) => {
      const billWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        status: { in: [BillStatus.PAID, BillStatus.PARTIALLY_PAID] },
        paidAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        billWhere.outletId = ctx.outletId;
      }

      const bills = await tx.bill.findMany({
        where: billWhere as any,
        select: {
          id: true,
          subtotalPaise: true,
          discountPaise: true,
          totalPaise: true,
          cgstPaise: true,
          sgstPaise: true,
          gstRateBps: true,
          taxMode: true,
        },
      });

      let taxableSalesPaise = 0;
      let cgstPaise = 0;
      let sgstPaise = 0;

      const linesForBreakdown: Array<{
        gstRateBps: number;
        taxableAmountPaise: number;
        cgstPaise: number;
        sgstPaise: number;
      }> = [];

      for (const b of bills) {
        cgstPaise += b.cgstPaise || 0;
        sgstPaise += b.sgstPaise || 0;
        const bTaxable =
          b.taxMode === 'INCLUSIVE'
            ? Math.max(0, (b.totalPaise || 0) - (b.cgstPaise || 0) - (b.sgstPaise || 0))
            : Math.max(0, (b.subtotalPaise || 0) - (b.discountPaise || 0));
        taxableSalesPaise += bTaxable;

        linesForBreakdown.push({
          gstRateBps: b.gstRateBps ?? 500,
          taxableAmountPaise: bTaxable,
          cgstPaise: b.cgstPaise,
          sgstPaise: b.sgstPaise,
        });
      }

      const rateWiseBreakdown = computeGstRateBreakdown(linesForBreakdown);

      return {
        period: ctx.period,
        taxableSalesPaise,
        cgstPaise,
        sgstPaise,
        igstPaise: 0,
        totalTaxPaise: cgstPaise + sgstPaise,
        rateWiseBreakdown,
        statutoryDisclaimer: FINANCIAL_DEFINITIONS.statutoryDisclaimer,
      };
    }, ctx.tenantId);
  }

  // ==========================================================================
  // 7. DISCOUNTS, REFUNDS & CANCELLATIONS
  // ==========================================================================

  async getDiscountsRefundsReport(
    principal: AuthenticatedPrincipal,
    query: ReportQueryDto,
  ): Promise<DiscountsRefundsReportDto> {
    const ctx = await this.resolveReportContext(principal, query);

    return this.prisma.runInTenantTx(async (tx) => {
      // 1. Bills in range with discounts or refunds
      const billWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        createdAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        billWhere.outletId = ctx.outletId;
      }

      const bills = await tx.bill.findMany({
        where: billWhere as any,
        select: {
          id: true,
          billNumber: true,
          discountPaise: true,
          discountReason: true,
          refundedPaise: true,
          status: true,
          couponId: true,
          createdAt: true,
        },
      });

      // 2. Coupon redemptions in range
      const redemptions = await tx.couponRedemption.findMany({
        where: {
          tenantId: ctx.tenantId,
          redeemedAt: {
            gte: ctx.dateRange.from,
            lte: ctx.dateRange.to,
          },
        },
        include: {
          coupon: { select: { code: true } },
          bill: { select: { billNumber: true } },
        },
      });

      // 3. Refunds in range
      const refundWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        createdAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        refundWhere.outletId = ctx.outletId;
      }
      const refunds = await tx.refund.findMany({
        where: refundWhere as any,
        include: {
          bill: { select: { billNumber: true } },
        },
      });

      // 4. Cancelled orders
      const orderWhere: Record<string, unknown> = {
        tenantId: ctx.tenantId,
        kitchenStatus: 'CANCELLED',
        createdAt: {
          gte: ctx.dateRange.from,
          lte: ctx.dateRange.to,
        },
      };
      if (ctx.outletId) {
        orderWhere.outletId = ctx.outletId;
      }
      const cancelledOrders = await tx.order.findMany({
        where: orderWhere as any,
        select: { id: true, createdAt: true },
      });

      let totalDiscountsPaise = 0;
      let couponDiscountsPaise = 0;
      let totalRefundsPaise = 0;
      let voidedBillsCount = 0;

      const auditEvents: Array<{
        id: string;
        type: 'DISCOUNT' | 'COUPON' | 'REFUND' | 'CANCELLED_ORDER' | 'VOIDED_BILL';
        referenceNumber: string;
        amountPaise: number;
        reason: string | null;
        timestamp: string;
      }> = [];

      for (const b of bills) {
        if (b.discountPaise > 0) {
          totalDiscountsPaise += b.discountPaise;
          if (!b.couponId) {
            auditEvents.push({
              id: `disc-${b.id}`,
              type: 'DISCOUNT',
              referenceNumber: b.billNumber,
              amountPaise: b.discountPaise,
              reason: b.discountReason || 'Manual bill discount',
              timestamp: b.createdAt.toISOString(),
            });
          }
        }
        if (b.status === BillStatus.VOID) {
          voidedBillsCount += 1;
          auditEvents.push({
            id: `void-${b.id}`,
            type: 'VOIDED_BILL',
            referenceNumber: b.billNumber,
            amountPaise: 0,
            reason: 'Bill voided by staff/manager',
            timestamp: b.createdAt.toISOString(),
          });
        }
      }

      for (const r of redemptions) {
        couponDiscountsPaise += r.discountPaise;
        auditEvents.push({
          id: `cpn-${r.id}`,
          type: 'COUPON',
          referenceNumber: r.bill?.billNumber || 'Bill',
          amountPaise: r.discountPaise,
          reason: `Coupon ${r.coupon?.code || ''}`,
          timestamp: r.redeemedAt.toISOString(),
        });
      }

      for (const rf of refunds) {
        totalRefundsPaise += rf.amountPaise;
        auditEvents.push({
          id: `ref-${rf.id}`,
          type: 'REFUND',
          referenceNumber: rf.bill?.billNumber || 'Bill',
          amountPaise: rf.amountPaise,
          reason: rf.reason || 'Payment refund',
          timestamp: rf.createdAt.toISOString(),
        });
      }

      for (const co of cancelledOrders) {
        auditEvents.push({
          id: `ord-${co.id}`,
          type: 'CANCELLED_ORDER',
          referenceNumber: `Order #${co.id.slice(0, 8)}`,
          amountPaise: 0,
          reason: 'Order cancelled in kitchen',
          timestamp: co.createdAt.toISOString(),
        });
      }

      const manualDiscountsPaise = Math.max(0, totalDiscountsPaise - couponDiscountsPaise);

      auditEvents.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

      return {
        period: ctx.period,
        totalDiscountsPaise,
        manualDiscountsPaise,
        couponDiscountsPaise,
        totalRefundsPaise,
        cancelledOrdersCount: cancelledOrders.length,
        voidedBillsCount,
        auditEvents,
      };
    }, ctx.tenantId);
  }

  // ==========================================================================
  // 8. REPORT EXPORT (CSV & PDF)
  // ==========================================================================

  async exportReport(
    principal: AuthenticatedPrincipal,
    query: ReportQueryDto,
  ): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
    const ctx = await this.resolveReportContext(principal, query);
    const overview = await this.getOwnerOverview(principal, query);
    const sales = await this.getSalesReport(principal, query);
    const items = await this.getItemPerformanceReport(principal, query);
    const tax = await this.getGstTaxReport(principal, query);

    const safeDate = `${ctx.dateRange.fromStr}_to_${ctx.dateRange.toStr}`;

    if (query.format === 'pdf') {
      const buffer = await this.generateReportPdf(ctx, overview, sales, items, tax);
      return {
        buffer,
        filename: `Ordino_Report_${safeDate}.pdf`,
        contentType: 'application/pdf',
      };
    }

    // Default: CSV export
    const csvContent = this.generateReportCsv(ctx, overview, sales, items, tax);
    return {
      buffer: Buffer.from(csvContent, 'utf-8'),
      filename: `Ordino_Report_${safeDate}.csv`,
      contentType: 'text/csv; charset=utf-8',
    };
  }

  private generateReportCsv(
    ctx: any,
    overview: OwnerOverviewReportDto,
    sales: SalesReportDto,
    items: ItemPerformanceReportDto,
    tax: GstTaxReportDto,
  ): string {
    const lines: string[] = [];

    // Header block
    lines.push(`ORDINO — Owner Business Analytics Report (Powered by AutoNex Technologies)`);
    lines.push(`Restaurant,${ctx.tenantName}`);
    lines.push(`Outlet,${ctx.outletName}`);
    lines.push(`Period,${ctx.period.preset} (${ctx.dateRange.fromStr} to ${ctx.dateRange.toStr})`);
    lines.push(`Generated At,${new Date().toISOString()}`);
    lines.push(`Timezone,${ctx.timezone}`);
    lines.push(``);

    // Section 1: Executive KPI Summary
    lines.push(`1. EXECUTIVE SALES SUMMARY (All currency in INR)`);
    lines.push(`Metric,Amount (INR),Notes`);
    lines.push(
      `Gross Sales,${formatInrFromPaise(overview.grossSalesPaise)},Total menu sales before deductions`,
    );
    lines.push(
      `Discounts,${formatInrFromPaise(overview.discountsPaise)},Manual waivers & coupon discounts`,
    );
    lines.push(`Refunds,${formatInrFromPaise(overview.refundsPaise)},Payments returned to patrons`);
    lines.push(
      `Net Sales,${formatInrFromPaise(overview.netSalesPaise)},True food & beverage revenue`,
    );
    lines.push(`Total Settled Orders,${overview.totalOrdersCount},Bills completed`);
    lines.push(
      `Average Order Value (AOV),${formatInrFromPaise(overview.averageOrderValuePaise)},Gross sales / orders`,
    );
    lines.push(
      `Total Tax (GST),${formatInrFromPaise(overview.taxSummary.totalTaxPaise)},CGST + SGST collected`,
    );
    lines.push(``);

    // Section 2: Payment Methods
    lines.push(`2. PAYMENT METHOD BREAKDOWN`);
    lines.push(`Method,Transactions,Amount (INR),Share (%)`);
    for (const p of sales.byPaymentMethod) {
      lines.push(
        `${p.label},${p.count},${formatInrFromPaise(p.amountPaise)},${(p.percentageBps / 100).toFixed(1)}%`,
      );
    }
    lines.push(``);

    // Section 3: Daily Sales Trends
    lines.push(`3. DAILY SALES BREAKDOWN`);
    lines.push(
      `Date,Orders,Gross Sales (INR),Discounts (INR),Refunds (INR),Net Sales (INR),Tax (INR)`,
    );
    for (const d of sales.dailySales) {
      lines.push(
        `${d.date},${d.ordersCount},${formatInrFromPaise(d.grossSalesPaise)},${formatInrFromPaise(d.discountsPaise)},${formatInrFromPaise(d.refundsPaise)},${formatInrFromPaise(d.netSalesPaise)},${formatInrFromPaise(d.taxPaise)}`,
      );
    }
    lines.push(``);

    // Section 4: Top Selling Items
    lines.push(`4. TOP SELLING DISHES`);
    lines.push(`Item Name,Category,Quantity Sold,Total Sales (INR),Current Menu Price (INR)`);
    for (const it of items.topSellingItems) {
      lines.push(
        `"${it.name.replace(/"/g, '""')}",${it.categoryName},${it.quantitySold},${formatInrFromPaise(it.totalSalesPaise)},${formatInrFromPaise(it.currentPricePaise)}`,
      );
    }
    lines.push(``);

    // Section 5: GST Breakdown
    lines.push(`5. GST TAX BREAKDOWN (Informational Snapshot)`);
    lines.push(`Tax Rate (%),Taxable Amount (INR),CGST (INR),SGST (INR),Total Tax (INR)`);
    for (const t of tax.rateWiseBreakdown) {
      lines.push(
        `${t.ratePercent}%,${formatInrFromPaise(t.taxableAmountPaise)},${formatInrFromPaise(t.cgstPaise)},${formatInrFromPaise(t.sgstPaise)},${formatInrFromPaise(t.totalTaxPaise)}`,
      );
    }
    lines.push(``);
    lines.push(`Disclaimer: ${FINANCIAL_DEFINITIONS.profitDisclaimer}`);
    lines.push(`Statutory Disclaimer: ${FINANCIAL_DEFINITIONS.statutoryDisclaimer}`);

    return lines.join('\n');
  }

  private generateReportPdf(
    ctx: any,
    overview: OwnerOverviewReportDto,
    sales: SalesReportDto,
    items: ItemPerformanceReportDto,
    tax: GstTaxReportDto,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 36,
        info: {
          Title: `ORDINO Business Report — ${ctx.tenantName}`,
          Author: 'ORDINO — Powered by AutoNex Technologies',
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageWidth = doc.page.width - 72;

      // Header
      doc.fontSize(18).font('Helvetica-Bold').text(ctx.tenantName, { align: 'center' });
      doc
        .fontSize(10)
        .font('Helvetica')
        .fillColor('#64748b')
        .text(`${ctx.outletName} | Business Performance Report`, { align: 'center' });
      doc.text(
        `Period: ${ctx.period.preset.toUpperCase()} (${ctx.dateRange.fromStr} to ${ctx.dateRange.toStr})`,
        { align: 'center' },
      );
      doc.moveDown(1);

      // Section 1: Executive KPI Table
      doc
        .fontSize(12)
        .font('Helvetica-Bold')
        .fillColor('#0f172a')
        .text('1. Executive Sales Summary');
      doc.fontSize(9).font('Helvetica').fillColor('#334155');

      const kpis = [
        ['Gross Sales (Menu Value):', formatInrFromPaise(overview.grossSalesPaise)],
        ['Discounts Given:', formatInrFromPaise(overview.discountsPaise)],
        ['Refunds Processed:', formatInrFromPaise(overview.refundsPaise)],
        ['Net Sales (Realized Revenue):', formatInrFromPaise(overview.netSalesPaise)],
        ['Settled Orders:', String(overview.totalOrdersCount)],
        ['Average Order Value (AOV):', formatInrFromPaise(overview.averageOrderValuePaise)],
        ['GST Tax Collected:', formatInrFromPaise(overview.taxSummary.totalTaxPaise)],
      ];

      kpis.forEach(([label, val]) => {
        const safeLabel = (label ?? '').padEnd(35, ' ');
        doc.text(`${safeLabel} ${val}`);
      });
      doc.moveDown(1);

      // Section 2: Payments
      doc.fontSize(12).font('Helvetica-Bold').fillColor('#0f172a').text('2. Payments Collected');
      doc.fontSize(9).font('Helvetica').fillColor('#334155');

      sales.byPaymentMethod.forEach((p) => {
        doc.text(
          `${p.label.padEnd(25, ' ')} ${p.count} txns   ${formatInrFromPaise(p.amountPaise).padEnd(12, ' ')} (${(p.percentageBps / 100).toFixed(1)}%)`,
        );
      });
      doc.moveDown(1);

      // Section 3: Top Dishes
      doc.fontSize(12).font('Helvetica-Bold').fillColor('#0f172a').text('3. Top Selling Items');
      doc.fontSize(9).font('Helvetica').fillColor('#334155');

      items.topSellingItems.slice(0, 5).forEach((it, idx) => {
        doc.text(
          `${idx + 1}. ${it.name.padEnd(30, ' ')} (${it.categoryName})   Qty: ${it.quantitySold}   Sales: ${formatInrFromPaise(it.totalSalesPaise)}`,
        );
      });
      doc.moveDown(1);

      // Section 4: GST Summary
      doc.fontSize(12).font('Helvetica-Bold').fillColor('#0f172a').text('4. Tax (GST) Summary');
      doc.fontSize(9).font('Helvetica').fillColor('#334155');

      tax.rateWiseBreakdown.forEach((t) => {
        doc.text(
          `GST Rate ${t.ratePercent}%   Taxable: ${formatInrFromPaise(t.taxableAmountPaise)}   CGST: ${formatInrFromPaise(t.cgstPaise)}   SGST: ${formatInrFromPaise(t.sgstPaise)}   Total: ${formatInrFromPaise(t.totalTaxPaise)}`,
        );
      });
      doc.moveDown(1.5);

      // Disclaimers
      doc
        .fontSize(7.5)
        .font('Helvetica-Oblique')
        .fillColor('#64748b')
        .text(FINANCIAL_DEFINITIONS.profitDisclaimer, { width: pageWidth });
      doc.moveDown(0.5);
      doc
        .fontSize(7.5)
        .font('Helvetica-Oblique')
        .fillColor('#64748b')
        .text(FINANCIAL_DEFINITIONS.statutoryDisclaimer, { width: pageWidth });

      doc.end();
    });
  }
}
