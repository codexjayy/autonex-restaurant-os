import { Injectable, NotFoundException } from '@nestjs/common';
import { EscPosBuilder, generateCashDrawerKickCommand } from '@autonex/shared';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  CreatePrinterDto,
  KickCashDrawerDto,
  ListPrintersQueryDto,
  UpdatePrinterDto,
} from './dto/printer.dto';

@Injectable()
export class PrintersService {
  constructor(private readonly prisma: PrismaService) {}

  async listPrinters(principal: AuthenticatedPrincipal, query: ListPrintersQueryDto) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      return tx.printerDevice.findMany({
        where: {
          tenantId: principal.tenantId,
          outletId: query.outletId,
        },
        orderBy: [{ isDefaultReceipt: 'desc' }, { isDefaultKot: 'desc' }, { name: 'asc' }],
      });
    }, principal.tenantId);
  }

  async getPrinter(principal: AuthenticatedPrincipal, id: string) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      const printer = await tx.printerDevice.findFirst({
        where: { id, tenantId: principal.tenantId },
      });
      if (!printer) {
        throw new NotFoundException(`Printer device ${id} not found`);
      }
      return printer;
    }, principal.tenantId);
  }

  async createPrinter(principal: AuthenticatedPrincipal, dto: CreatePrinterDto) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      // If setting default, unset others first
      if (dto.isDefaultReceipt) {
        await tx.printerDevice.updateMany({
          where: { tenantId: principal.tenantId, outletId: dto.outletId, isDefaultReceipt: true },
          data: { isDefaultReceipt: false },
        });
      }
      if (dto.isDefaultKot) {
        await tx.printerDevice.updateMany({
          where: { tenantId: principal.tenantId, outletId: dto.outletId, isDefaultKot: true },
          data: { isDefaultKot: false },
        });
      }

      return tx.printerDevice.create({
        data: {
          tenantId: principal.tenantId,
          outletId: dto.outletId,
          name: dto.name,
          connectionType: dto.connectionType ?? 'BROWSER',
          ipAddress: dto.ipAddress,
          port: dto.port ?? 9100,
          paperWidth: dto.paperWidth ?? 'WIDTH_80MM',
          station: dto.station ?? 'BILLING',
          isDefaultReceipt: dto.isDefaultReceipt ?? false,
          isDefaultKot: dto.isDefaultKot ?? false,
          isActive: dto.isActive ?? true,
          metadataJson: (dto.metadataJson ?? {}) as any,
        },
      });
    }, principal.tenantId);
  }

  async updatePrinter(principal: AuthenticatedPrincipal, id: string, dto: UpdatePrinterDto) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      const existing = await tx.printerDevice.findFirst({
        where: { id, tenantId: principal.tenantId },
      });
      if (!existing) {
        throw new NotFoundException(`Printer device ${id} not found`);
      }

      if (dto.isDefaultReceipt) {
        await tx.printerDevice.updateMany({
          where: {
            tenantId: principal.tenantId,
            outletId: existing.outletId,
            isDefaultReceipt: true,
          },
          data: { isDefaultReceipt: false },
        });
      }
      if (dto.isDefaultKot) {
        await tx.printerDevice.updateMany({
          where: { tenantId: principal.tenantId, outletId: existing.outletId, isDefaultKot: true },
          data: { isDefaultKot: false },
        });
      }

      return tx.printerDevice.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.connectionType !== undefined && { connectionType: dto.connectionType }),
          ...(dto.ipAddress !== undefined && { ipAddress: dto.ipAddress }),
          ...(dto.port !== undefined && { port: dto.port }),
          ...(dto.paperWidth !== undefined && { paperWidth: dto.paperWidth }),
          ...(dto.station !== undefined && { station: dto.station }),
          ...(dto.isDefaultReceipt !== undefined && { isDefaultReceipt: dto.isDefaultReceipt }),
          ...(dto.isDefaultKot !== undefined && { isDefaultKot: dto.isDefaultKot }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
          ...(dto.metadataJson !== undefined && { metadataJson: dto.metadataJson as any }),
        },
      });
    }, principal.tenantId);
  }

  async deletePrinter(principal: AuthenticatedPrincipal, id: string) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      const existing = await tx.printerDevice.findFirst({
        where: { id, tenantId: principal.tenantId },
      });
      if (!existing) {
        throw new NotFoundException(`Printer device ${id} not found`);
      }
      await tx.printerDevice.delete({ where: { id } });
      return { success: true, deletedId: id };
    }, principal.tenantId);
  }

  async generateTestPrint(principal: AuthenticatedPrincipal, id: string) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      const printer = await tx.printerDevice.findFirst({
        where: { id, tenantId: principal.tenantId },
        include: { outlet: true, tenant: true },
      });
      if (!printer) {
        throw new NotFoundException(`Printer device ${id} not found`);
      }

      const is58mm = printer.paperWidth === 'WIDTH_58MM';
      const lineWidth = is58mm ? 32 : 48;
      const builder = new EscPosBuilder();

      builder.alignCenter().bold(true).setTextSize(1, 2);
      builder.textLine('ORDINO HARDWARE TEST');
      builder.normalText();
      builder.divider('=', lineWidth);

      builder.alignLeft();
      builder.twoColumnLine(
        `Printer: ${printer.name}`,
        `Width: ${is58mm ? '58mm' : '80mm'}`,
        lineWidth,
      );
      builder.twoColumnLine(
        `Type: ${printer.connectionType}`,
        `Station: ${printer.station}`,
        lineWidth,
      );
      if (printer.ipAddress) {
        builder.twoColumnLine(`IP: ${printer.ipAddress}`, `Port: ${printer.port}`, lineWidth);
      }
      builder.twoColumnLine(`Outlet: ${printer.outlet.name}`, '', lineWidth);
      builder.twoColumnLine(`Date: ${new Date().toLocaleString('en-IN')}`, '', lineWidth);

      builder.divider('-', lineWidth);
      builder.bold(true).textLine('FONT & STYLING TEST:').bold(false);
      builder.textLine('Normal font text verification');
      builder.bold(true).textLine('BOLD FONT TEST').bold(false);
      builder.setTextSize(2, 2).bold(true).textLine('DOUBLE SIZE').normalText();

      builder.divider('-', lineWidth);
      builder.alignCenter().textLine('BARCODE / QR DIAGNOSTIC:');
      builder.printQrCode('https://ordino.autonextechnologies.in/hardware/test', is58mm ? 5 : 7);

      builder.divider('=', lineWidth);
      builder.alignCenter().textLine('--- HARDWARE TEST PASS ---');
      builder.textLine('AutoNex Technologies');

      builder.cutPaper(true);

      const rawBytes = builder.build();
      const base64Payload = Buffer.from(rawBytes).toString('base64');

      return {
        printerId: printer.id,
        printerName: printer.name,
        connectionType: printer.connectionType,
        ipAddress: printer.ipAddress,
        port: printer.port,
        paperWidth: printer.paperWidth,
        byteLength: rawBytes.length,
        base64Payload,
        timestamp: new Date().toISOString(),
      };
    }, principal.tenantId);
  }

  async kickCashDrawer(principal: AuthenticatedPrincipal, dto: KickCashDrawerDto) {
    return this.prisma.runInTenantTx(async (tx: any) => {
      // 1. Audit log the drawer open action
      await tx.auditLog.create({
        data: {
          tenantId: principal.tenantId,
          userId: principal.userId,
          action: 'CASH_DRAWER_KICK_MANUAL',
          resource: 'cash_drawer',
          detailsJson: {
            outletId: dto.outletId,
            reason: dto.reason ?? 'Manual drawer kick from POS terminal',
            timestamp: new Date().toISOString(),
          },
        },
      });

      // 2. Generate standard ESC/POS drawer kick byte sequence
      const kickBytes = generateCashDrawerKickCommand(0);
      const base64Payload = Buffer.from(kickBytes).toString('base64');

      return {
        success: true,
        outletId: dto.outletId,
        action: 'DRAWER_KICK_EXECUTED',
        base64Payload,
        commandHex: Buffer.from(kickBytes).toString('hex'),
        timestamp: new Date().toISOString(),
      };
    }, principal.tenantId);
  }
}
