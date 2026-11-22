import { Injectable } from '@nestjs/common';
import { formatInrFromPaise, type ZReportSummaryDto } from '@autonex/shared';
import PDFDocument from 'pdfkit';

@Injectable()
export class ZReportPdfService {
  private collectPdfBuffer(draw: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: [260, 850],
        margin: 16,
        info: {
          Title: 'ORDINO Daily Z-Report',
          Producer: 'ORDINO — Powered by AutoNex Technologies',
        },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      draw(doc);
      doc.end();
    });
  }

  async buildZReportPdf(
    report: ZReportSummaryDto,
    meta?: {
      restaurantName?: string;
      outletName?: string;
      outletAddress?: string | null;
      gstin?: string | null;
      openedByStaffName?: string;
      closedByStaffName?: string;
      openedAt?: string;
      closedAt?: string;
    },
  ): Promise<Buffer> {
    return this.collectPdfBuffer((doc) => {
      const width = doc.page.width - 32;

      // Header
      doc
        .font('Helvetica-Bold')
        .fontSize(12)
        .text(meta?.restaurantName || 'AutoNex Restaurant', { align: 'center', width });

      if (meta?.outletName) {
        doc.font('Helvetica').fontSize(9).text(meta.outletName, { align: 'center', width });
      }

      if (meta?.outletAddress) {
        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor('#475569')
          .text(meta.outletAddress, { align: 'center', width });
      }

      if (meta?.gstin) {
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor('#0f172a')
          .text(`GSTIN: ${meta.gstin}`, { align: 'center', width });
      }

      doc.moveDown(0.5);
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor('#0f172a')
        .text('========================================', { align: 'center', width })
        .text('DAILY Z-REPORT (SHIFT CLOSE)', { align: 'center', width })
        .text('========================================', { align: 'center', width });

      doc.moveDown(0.3);
      doc.fontSize(8).font('Helvetica');

      const printRow = (label: string, value: string, isBold = false) => {
        if (isBold) {
          doc.font('Helvetica-Bold');
        } else {
          doc.font('Helvetica');
        }
        const y = doc.y;
        doc.text(label, 16, y, { width: width - 80, align: 'left' });
        doc.text(value, 16 + width - 80, y, { width: 80, align: 'right' });
        doc.font('Helvetica');
      };

      printRow('Report #:', report.reportNumber);
      printRow('Business Date:', report.businessDate);
      printRow('Session ID:', report.drawerSessionId.slice(0, 8));
      if (meta?.openedAt) {
        printRow(
          'Opened At:',
          new Date(meta.openedAt).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        );
      }
      if (meta?.closedAt) {
        printRow(
          'Closed At:',
          new Date(meta.closedAt).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        );
      }
      if (meta?.openedByStaffName) {
        printRow('Opened By:', meta.openedByStaffName);
      }
      if (meta?.closedByStaffName) {
        printRow('Closed By:', meta.closedByStaffName);
      }

      doc.moveDown(0.5);
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('--- SALES SUMMARY ---', { align: 'center', width });
      doc.fontSize(8);
      printRow('Gross Sales', formatInrFromPaise(report.grossSalesPaise));
      printRow('Discounts', `-${formatInrFromPaise(report.discountPaise)}`);
      printRow('Refunds', `-${formatInrFromPaise(report.refundPaise)}`);
      printRow('Net Sales', formatInrFromPaise(report.netSalesPaise), true);

      doc.moveDown(0.5);
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('--- TAX SUMMARY ---', { align: 'center', width });
      doc.fontSize(8);
      printRow('Taxable Amount', formatInrFromPaise(report.taxablePaise));
      printRow('CGST', formatInrFromPaise(report.cgstPaise));
      printRow('SGST', formatInrFromPaise(report.sgstPaise));
      printRow('Total GST', formatInrFromPaise(report.cgstPaise + report.sgstPaise), true);

      doc.moveDown(0.5);
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('--- PAYMENT BREAKDOWN ---', { align: 'center', width });
      doc.fontSize(8);
      printRow('Cash', formatInrFromPaise(report.cashSalesPaise));
      printRow('UPI', formatInrFromPaise(report.upiSalesPaise));
      printRow('Card', formatInrFromPaise(report.cardSalesPaise));
      printRow('Other', formatInrFromPaise(report.otherSalesPaise));
      printRow(
        'Total Tendered',
        formatInrFromPaise(
          report.cashSalesPaise +
            report.upiSalesPaise +
            report.cardSalesPaise +
            report.otherSalesPaise,
        ),
        true,
      );

      doc.moveDown(0.5);
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('--- CASH DRAWER RECONCILIATION ---', { align: 'center', width });
      doc.fontSize(8);
      printRow('Opening Float', formatInrFromPaise(report.openingFloatPaise));
      printRow('Cash Sales (+)', formatInrFromPaise(report.cashSalesPaise));
      printRow('Cash In / Additions (+)', formatInrFromPaise(report.cashAdditionsPaise));
      printRow('Cash Out / Expenses (-)', formatInrFromPaise(report.cashExpensesPaise));
      printRow('Expected In Drawer', formatInrFromPaise(report.expectedCashPaise), true);
      printRow('Actual Counted', formatInrFromPaise(report.actualCashPaise), true);

      const varianceLabel =
        report.variancePaise === 0
          ? 'BALANCED (₹0.00)'
          : report.variancePaise > 0
            ? `OVER (+${formatInrFromPaise(report.variancePaise)})`
            : `SHORT (${formatInrFromPaise(report.variancePaise)})`;

      printRow('Cash Variance', varianceLabel, true);

      doc.moveDown(1);
      doc.text('----------------------------------------', { align: 'center', width });
      doc.moveDown(0.5);
      doc.text('Cashier Signature: __________________', 16);
      doc.moveDown(0.8);
      doc.text('Manager Signature: __________________', 16);

      doc.moveDown(1);
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#64748b')
        .text('Generated by AutoNex Restaurant OS', { align: 'center', width })
        .text(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }), {
          align: 'center',
          width,
        });
    });
  }
}
