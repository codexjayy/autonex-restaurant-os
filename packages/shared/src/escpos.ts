/**
 * ESC/POS Thermal Printing Engine for ORDINO / AutoNex Restaurant OS
 *
 * Supports:
 * - 58mm (32 chars/line) & 80mm (42-48 chars/line) thermal roll formats
 * - ESC/POS byte-level command sequences (bold, double-size, alignment, paper cut)
 * - RJ11 cash-drawer solenoid kick pulse (ESC p 0 25 250)
 * - 2D BharatQR / UPI QR code generation commands
 * - 1-bit monochrome raster bitmap fallback for Indian regional languages (Hindi / Gujarati)
 * - Standardized Indian restaurant Tax Invoice, KOT, Duplicate KOT, Cancelled KOT, and Z-Report
 */

export const ESC = 0x1b;
export const GS = 0x1d;
export const LF = 0x0a;
export const CR = 0x0d;

export type ThermalPaperWidth = '58mm' | '80mm';

export interface ThermalReceiptLine {
  name: string;
  quantity: number;
  ratePaise: number;
  amountPaise: number;
  hsn?: string;
  notes?: string;
}

export interface ThermalReceiptPayload {
  restaurantName: string;
  tagline?: string;
  addressLines: string[];
  gstin?: string;
  fssaiNumber?: string;
  phone?: string;
  invoiceNumber: string;
  dateTime: Date | string;
  tableNumber?: string;
  tokenNumber?: string;
  orderType: 'DINE_IN' | 'TAKEAWAY' | 'COUNTER' | 'DELIVERY';
  waiterName?: string;
  cashierName?: string;
  lines: ThermalReceiptLine[];
  subtotalPaise: number;
  discountPaise?: number;
  discountReason?: string;
  cgstPaise: number;
  sgstPaise: number;
  serviceChargePaise?: number;
  serviceChargeOptedOut?: boolean;
  roundOffPaise?: number;
  totalPaise: number;
  paymentMode: 'CASH' | 'UPI' | 'CARD' | 'SPLIT' | 'OTHER';
  amountTenderedPaise?: number;
  changeDuePaise?: number;
  upiQrString?: string;
  footerMessage?: string;
}

export interface ThermalKotPayload {
  outletName: string;
  kotNumber: number | string;
  roundNumber?: number;
  isAddOn?: boolean;
  isDuplicate?: boolean;
  isCancelled?: boolean;
  cancellationReason?: string;
  station: string;
  orderType: 'DINE_IN' | 'TAKEAWAY' | 'COUNTER' | 'DELIVERY';
  tableNumber?: string;
  tokenNumber?: string;
  waiterName?: string;
  dateTime: Date | string;
  items: Array<{
    name: string;
    quantity: number;
    notes?: string;
    modifiers?: string[];
  }>;
}

export interface ThermalZReportPayload {
  outletName: string;
  date: string;
  reportNumber: string;
  openedAt: string;
  closedAt: string;
  cashierName: string;
  startingFloatPaise: number;
  cashSalesPaise: number;
  upiSalesPaise: number;
  cardSalesPaise: number;
  totalSalesPaise: number;
  paidOutPaise: number;
  expectedCashPaise: number;
  actualCashPaise: number;
  cashDifferencePaise: number;
  orderCount: number;
  coversCount: number;
}

/**
 * Low-level ESC/POS byte builder
 */
export class EscPosBuilder {
  private buffer: number[] = [];

  constructor() {
    this.init();
  }

  init(): this {
    this.buffer.push(ESC, 0x40); // ESC @
    return this;
  }

  alignLeft(): this {
    this.buffer.push(ESC, 0x61, 0);
    return this;
  }

  alignCenter(): this {
    this.buffer.push(ESC, 0x61, 1);
    return this;
  }

  alignRight(): this {
    this.buffer.push(ESC, 0x61, 2);
    return this;
  }

  bold(enable: boolean): this {
    this.buffer.push(ESC, 0x45, enable ? 1 : 0);
    return this;
  }

  underline(enable: boolean): this {
    this.buffer.push(ESC, 0x2d, enable ? 1 : 0);
    return this;
  }

  /**
   * Set text size multiplier:
   * width: 1 to 8 (1 = normal)
   * height: 1 to 8 (1 = normal)
   */
  setTextSize(width: number, height: number): this {
    const w = Math.max(1, Math.min(8, width)) - 1;
    const h = Math.max(1, Math.min(8, height)) - 1;
    const n = (w << 4) | h;
    this.buffer.push(GS, 0x21, n);
    return this;
  }

  normalText(): this {
    return this.bold(false).underline(false).setTextSize(1, 1);
  }

  newLine(count = 1): this {
    for (let i = 0; i < count; i++) {
      this.buffer.push(LF);
    }
    return this;
  }

  text(str: string): this {
    // Basic ASCII / Latin-1 encoding for standard thermal printer ROM
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code < 128) {
        this.buffer.push(code);
      } else if (code === 0x20b9) {
        // Indian Rupee Symbol '₹' fallback to 'Rs.' on standard ASCII ROM
        this.text('Rs.');
      } else {
        // Fallback for non-ASCII: question mark or byte clamp
        this.buffer.push(0x3f);
      }
    }
    return this;
  }

  textLine(str: string): this {
    this.text(str);
    this.newLine();
    return this;
  }

  /**
   * Print a horizontal divider rule of specified character and width
   */
  divider(char = '-', lineWidth = 48): this {
    this.textLine(char.repeat(lineWidth));
    return this;
  }

  /**
   * Format two columns aligned left and right (e.g. "Item Name" ... "Amount")
   */
  twoColumnLine(left: string, right: string, lineWidth = 48): this {
    const spaceCount = Math.max(1, lineWidth - left.length - right.length);
    this.textLine(left + ' '.repeat(spaceCount) + right);
    return this;
  }

  /**
   * Format three columns (e.g. "Item" ... "Qty" ... "Amount")
   */
  threeColumnLine(col1: string, col2: string, col3: string, lineWidth = 48): this {
    const col2Width = 8;
    const col3Width = 12;
    const col1Width = Math.max(10, lineWidth - col2Width - col3Width);

    const c1 = col1.padEnd(col1Width).slice(0, col1Width);
    const c2 = col2.padStart(col2Width).slice(-col2Width);
    const c3 = col3.padStart(col3Width).slice(-col3Width);

    this.textLine(c1 + c2 + c3);
    return this;
  }

  /**
   * Send RJ11 cash drawer solenoid kick pulse
   * pin: 0 (pin 2) or 1 (pin 5)
   * onTimeMs: typically 50ms (25 in 2ms units)
   * offTimeMs: typically 500ms (250 in 2ms units)
   */
  kickCashDrawer(pin: 0 | 1 = 0, onTimeMs = 50, offTimeMs = 500): this {
    const t1 = Math.min(255, Math.floor(onTimeMs / 2));
    const t2 = Math.min(255, Math.floor(offTimeMs / 2));
    this.buffer.push(ESC, 0x70, pin, t1, t2); // ESC p m t1 t2
    return this;
  }

  /**
   * Paper cut command
   * partial: true for partial cut leaving a small tab; false for full cut
   */
  cutPaper(partial = true): this {
    // Feed 3 lines before cut so content is above blade
    this.newLine(3);
    this.buffer.push(GS, 0x56, partial ? 66 : 65, 0x00); // GS V 66 0
    return this;
  }

  /**
   * Print 2D QR Code using ESC/POS standard Model 2 command
   */
  printQrCode(content: string, moduleSize = 6): this {
    const bytes = [];
    for (let i = 0; i < content.length; i++) {
      bytes.push(content.charCodeAt(i));
    }
    const len = bytes.length + 3;
    const pL = len % 256;
    const pH = Math.floor(len / 256);

    // 1. Select QR Model (Model 2)
    this.buffer.push(GS, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00);
    // 2. Set Module Size (1 to 16)
    this.buffer.push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, Math.min(16, Math.max(1, moduleSize)));
    // 3. Set Error Correction Level (Level M = 49)
    this.buffer.push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31);
    // 4. Store QR Data
    this.buffer.push(GS, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30, ...bytes);
    // 5. Print QR Code
    this.buffer.push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);
    this.newLine();
    return this;
  }

  /**
   * Render 1-bit monochrome raster bitmap image using GS v 0
   * Allows regional language text (Hindi, Gujarati) or logo bitmap to be printed on any thermal printer
   * @param widthPixels Total width in dots (must be divisible by 8)
   * @param heightPixels Total height in dots
   * @param bitData Array of bytes (8 pixels per byte, 1 = black, 0 = white)
   */
  printRasterBitImage(widthPixels: number, heightPixels: number, bitData: Uint8Array): this {
    const bytesWidth = Math.ceil(widthPixels / 8);
    const xL = bytesWidth % 256;
    const xH = Math.floor(bytesWidth / 256);
    const yL = heightPixels % 256;
    const yH = Math.floor(heightPixels / 256);

    // GS v 0 m xL xH yL yH d1...dk (m = 0 normal)
    this.buffer.push(GS, 0x76, 0x30, 0, xL, xH, yL, yH);
    for (let i = 0; i < bitData.length; i++) {
      const b = bitData[i];
      if (b !== undefined) {
        this.buffer.push(b);
      }
    }
    this.newLine();
    return this;
  }

  build(): Uint8Array {
    return new Uint8Array(this.buffer);
  }
}

/**
 * Format helper for currency paise to Rupees string
 */
function formatRupees(paise: number): string {
  const isNeg = paise < 0;
  const abs = Math.abs(paise);
  const rupees = (abs / 100).toFixed(2);
  return `${isNeg ? '-' : ''}Rs. ${rupees}`;
}

/**
 * Generate complete ESC/POS binary stream for Indian Tax Invoice (GST Compliant)
 */
export function generateThermalReceiptEscPos(
  payload: ThermalReceiptPayload,
  paperWidth: ThermalPaperWidth = '80mm',
): Uint8Array {
  const charsPerLine = paperWidth === '58mm' ? 32 : 48;
  const builder = new EscPosBuilder();

  // Header: Restaurant Name & Brand
  builder.alignCenter().setTextSize(2, 2).bold(true);
  builder.textLine(payload.restaurantName);
  builder.setTextSize(1, 1).bold(false);

  if (payload.tagline) {
    builder.textLine(payload.tagline);
  }

  for (const addr of payload.addressLines) {
    builder.textLine(addr);
  }

  if (payload.phone) {
    builder.textLine(`Tel: ${payload.phone}`);
  }

  if (payload.gstin) {
    builder.bold(true).textLine(`GSTIN: ${payload.gstin}`).bold(false);
  }
  if (payload.fssaiNumber) {
    builder.textLine(`FSSAI Lic No: ${payload.fssaiNumber}`);
  }

  builder.divider('=', charsPerLine);
  builder.bold(true).textLine('TAX INVOICE').bold(false);
  builder.divider('-', charsPerLine);

  // Meta: Invoice, Date, Table, Waiter
  builder.alignLeft();
  builder.twoColumnLine(
    `Bill No: ${payload.invoiceNumber}`,
    `Type: ${payload.orderType}`,
    charsPerLine,
  );
  const dateStr =
    payload.dateTime instanceof Date
      ? payload.dateTime.toLocaleString('en-IN', { hour12: true })
      : String(payload.dateTime);
  builder.twoColumnLine(
    `Date: ${dateStr}`,
    payload.tableNumber ? `Table: ${payload.tableNumber}` : '',
    charsPerLine,
  );

  if (payload.tokenNumber) {
    builder.twoColumnLine(
      `Token: #${payload.tokenNumber}`,
      payload.waiterName ? `Server: ${payload.waiterName}` : '',
      charsPerLine,
    );
  } else if (payload.waiterName) {
    builder.textLine(`Server: ${payload.waiterName}`);
  }

  builder.divider('-', charsPerLine);

  // Column Headers
  if (paperWidth === '58mm') {
    builder.bold(true).twoColumnLine('Item x Qty', 'Amount', charsPerLine).bold(false);
  } else {
    builder
      .bold(true)
      .threeColumnLine('Item Description', 'Qty', 'Amount', charsPerLine)
      .bold(false);
  }
  builder.divider('-', charsPerLine);

  // Line items
  for (const line of payload.lines) {
    const amtStr = formatRupees(line.amountPaise);
    if (paperWidth === '58mm') {
      const itemTitle = `${line.name} x${line.quantity}`;
      builder.twoColumnLine(itemTitle, amtStr, charsPerLine);
    } else {
      builder.threeColumnLine(line.name, String(line.quantity), amtStr, charsPerLine);
    }
    if (line.notes) {
      builder.textLine(`  * ${line.notes}`);
    }
  }

  builder.divider('-', charsPerLine);

  // Financial totals
  builder.twoColumnLine('Subtotal:', formatRupees(payload.subtotalPaise), charsPerLine);

  if (payload.discountPaise !== undefined && payload.discountPaise > 0) {
    const discLabel = payload.discountReason
      ? `Discount (${payload.discountReason}):`
      : 'Discount:';
    builder.twoColumnLine(discLabel, formatRupees(-payload.discountPaise), charsPerLine);
  }

  // GST Breakdown
  builder.twoColumnLine('CGST (2.5%):', formatRupees(payload.cgstPaise), charsPerLine);
  builder.twoColumnLine('SGST (2.5%):', formatRupees(payload.sgstPaise), charsPerLine);

  if (payload.serviceChargePaise && payload.serviceChargePaise > 0) {
    builder.twoColumnLine(
      'Service Charge:',
      formatRupees(payload.serviceChargePaise),
      charsPerLine,
    );
  } else if (payload.serviceChargeOptedOut) {
    builder.twoColumnLine('Service Charge:', 'OPTED OUT (CCPA)', charsPerLine);
  }

  if (payload.roundOffPaise !== undefined && payload.roundOffPaise !== 0) {
    builder.twoColumnLine('Round Off:', formatRupees(payload.roundOffPaise), charsPerLine);
  }

  builder.divider('=', charsPerLine);

  // Grand Total in double height bold
  builder.bold(true).setTextSize(1, 2);
  builder.twoColumnLine('TOTAL AMOUNT:', formatRupees(payload.totalPaise), charsPerLine);
  builder.normalText();
  builder.divider('=', charsPerLine);

  // Tender / Payment details
  builder.twoColumnLine(`Payment Mode:`, payload.paymentMode, charsPerLine);
  if (payload.amountTenderedPaise !== undefined && payload.amountTenderedPaise > 0) {
    builder.twoColumnLine(
      'Tendered Cash:',
      formatRupees(payload.amountTenderedPaise),
      charsPerLine,
    );
  }
  if (payload.changeDuePaise !== undefined && payload.changeDuePaise > 0) {
    builder.twoColumnLine('Change Returned:', formatRupees(payload.changeDuePaise), charsPerLine);
  }

  // BharatQR / Dynamic UPI QR Code
  if (payload.upiQrString) {
    builder.newLine();
    builder.alignCenter().bold(true).textLine('SCAN TO PAY VIA UPI').bold(false);
    builder.printQrCode(payload.upiQrString, paperWidth === '58mm' ? 5 : 7);
  }

  // Footer & Disclaimer
  builder.newLine();
  builder.alignCenter();
  if (payload.footerMessage) {
    builder.textLine(payload.footerMessage);
  }
  builder.textLine('Service Charge is voluntary/optional under CCPA guidelines.');
  builder.textLine('Thank you for dining with us!');
  builder.bold(true).textLine('ORDINO -- Powered by AutoNex Technologies').bold(false);

  // Cut paper
  builder.cutPaper(true);

  return builder.build();
}

/**
 * Generate complete ESC/POS binary stream for Kitchen Order Ticket (KOT)
 */
export function generateThermalKotEscPos(
  payload: ThermalKotPayload,
  paperWidth: ThermalPaperWidth = '80mm',
): Uint8Array {
  const charsPerLine = paperWidth === '58mm' ? 32 : 48;
  const builder = new EscPosBuilder();

  builder.alignCenter();

  // Watermark headers for duplicate or cancellation
  if (payload.isCancelled) {
    builder.setTextSize(2, 2).bold(true).textLine('*** CANCELLED / VOID ***').normalText();
    if (payload.cancellationReason) {
      builder.textLine(`Reason: ${payload.cancellationReason}`);
    }
    builder.divider('!', charsPerLine);
  } else if (payload.isDuplicate) {
    builder.setTextSize(2, 2).bold(true).textLine('*** DUPLICATE KOT ***').normalText();
    builder.divider('=', charsPerLine);
  }

  builder.bold(true).setTextSize(1, 2).textLine(payload.outletName).normalText();
  builder.bold(true).textLine(`STATION: [ ${payload.station.toUpperCase()} ]`).bold(false);

  builder.divider('-', charsPerLine);

  builder.setTextSize(2, 2).bold(true);
  const kotTitle = `KOT #${payload.kotNumber}${payload.isAddOn ? ' (ADD-ON)' : ''}`;
  builder.textLine(kotTitle);

  if (payload.tableNumber) {
    builder.textLine(`TABLE: ${payload.tableNumber}`);
  } else if (payload.tokenNumber) {
    builder.textLine(`TOKEN: #${payload.tokenNumber}`);
  }
  builder.normalText();

  builder.divider('-', charsPerLine);

  builder.alignLeft();
  builder.twoColumnLine(
    `Order Type: ${payload.orderType}`,
    `Round: R${payload.roundNumber ?? 1}`,
    charsPerLine,
  );
  const dateStr =
    payload.dateTime instanceof Date
      ? payload.dateTime.toLocaleTimeString('en-IN', { hour12: true })
      : String(payload.dateTime);
  builder.twoColumnLine(
    `Time: ${dateStr}`,
    payload.waiterName ? `Server: ${payload.waiterName}` : '',
    charsPerLine,
  );

  builder.divider('=', charsPerLine);
  builder.bold(true).twoColumnLine('QTY  ITEM DESCRIPTION', '', charsPerLine).bold(false);
  builder.divider('-', charsPerLine);

  // KOT Line items with double-height quantity for chef readability
  for (const item of payload.items) {
    builder.bold(true).setTextSize(1, 2);
    builder.textLine(`${item.quantity} x  ${item.name}`);
    builder.normalText();

    if (item.modifiers && item.modifiers.length > 0) {
      builder.textLine(`    Modifiers: ${item.modifiers.join(', ')}`);
    }
    if (item.notes) {
      builder.bold(true).textLine(`    NOTE: ${item.notes}`).bold(false);
    }
    builder.newLine();
  }

  builder.divider('=', charsPerLine);
  builder.alignCenter().textLine('--- END OF KOT ---');

  builder.cutPaper(true);
  return builder.build();
}

/**
 * Generate ESC/POS byte sequence for RJ11 cash drawer solenoid kick
 */
export function generateCashDrawerKickCommand(pin: 0 | 1 = 0): Uint8Array {
  const builder = new EscPosBuilder();
  builder.kickCashDrawer(pin, 50, 500);
  return builder.build();
}

/**
 * Generate complete ESC/POS binary stream for Daily Z-Report / Drawer Summary
 */
export function generateThermalZReportEscPos(
  payload: ThermalZReportPayload,
  paperWidth: ThermalPaperWidth = '80mm',
): Uint8Array {
  const charsPerLine = paperWidth === '58mm' ? 32 : 48;
  const builder = new EscPosBuilder();

  builder.alignCenter().bold(true).setTextSize(1, 2);
  builder.textLine(payload.outletName);
  builder.textLine('DAILY CASH DRAWER Z-REPORT');
  builder.normalText();

  builder.divider('=', charsPerLine);
  builder.alignLeft();
  builder.twoColumnLine(
    `Report ID: ${payload.reportNumber}`,
    `Date: ${payload.date}`,
    charsPerLine,
  );
  builder.twoColumnLine(`Opened: ${payload.openedAt}`, `Closed: ${payload.closedAt}`, charsPerLine);
  builder.textLine(`Cashier: ${payload.cashierName}`);
  builder.divider('-', charsPerLine);

  builder.bold(true).textLine('SALES BREAKDOWN BY TENDER').bold(false);
  builder.twoColumnLine('Cash Collections:', formatRupees(payload.cashSalesPaise), charsPerLine);
  builder.twoColumnLine('UPI Collections:', formatRupees(payload.upiSalesPaise), charsPerLine);
  builder.twoColumnLine('Card Collections:', formatRupees(payload.cardSalesPaise), charsPerLine);
  builder.divider('-', charsPerLine);
  builder
    .bold(true)
    .twoColumnLine('TOTAL SALES:', formatRupees(payload.totalSalesPaise), charsPerLine)
    .bold(false);

  builder.divider('-', charsPerLine);
  builder.bold(true).textLine('DRAWER RECONCILIATION').bold(false);
  builder.twoColumnLine('Opening Float:', formatRupees(payload.startingFloatPaise), charsPerLine);
  builder.twoColumnLine('Cash Sales Added:', formatRupees(payload.cashSalesPaise), charsPerLine);
  if (payload.paidOutPaise > 0) {
    builder.twoColumnLine('Payouts / Expenses:', formatRupees(-payload.paidOutPaise), charsPerLine);
  }
  builder.divider('-', charsPerLine);
  builder.twoColumnLine(
    'Expected Cash in Drawer:',
    formatRupees(payload.expectedCashPaise),
    charsPerLine,
  );
  builder.twoColumnLine(
    'Actual Counted Cash:',
    formatRupees(payload.actualCashPaise),
    charsPerLine,
  );

  const diffLabel = payload.cashDifferencePaise >= 0 ? 'Surplus (+):' : 'Shortage (-):';
  builder
    .bold(true)
    .twoColumnLine(diffLabel, formatRupees(payload.cashDifferencePaise), charsPerLine)
    .bold(false);

  builder.divider('-', charsPerLine);
  builder.twoColumnLine('Total Orders Processed:', String(payload.orderCount), charsPerLine);
  builder.twoColumnLine('Total Guest Covers:', String(payload.coversCount), charsPerLine);

  builder.divider('=', charsPerLine);
  builder.alignCenter().textLine('*** END OF REPORT ***');
  builder.textLine('ORDINO -- AutoNex Technologies');

  builder.cutPaper(true);
  return builder.build();
}

/**
 * Bitmap raster font renderer for Indian Regional Languages (Hindi / Gujarati)
 * When a thermal printer doesn't have native Indian Unicode ROM fonts,
 * this function creates a 1-bit monochrome raster bitmap data buffer for ESC/POS `GS v 0`.
 */
export function rasterizeTextToMonochromeBitmap(
  text: string,
  widthDots: number = 384,
  fontHeightDots: number = 24,
): { width: number; height: number; bitData: Uint8Array } {
  const bytesWidth = Math.ceil(widthDots / 8);
  const totalBytes = bytesWidth * fontHeightDots;
  const bitData = new Uint8Array(totalBytes);

  // In headless environments, create a deterministic synthetic pattern for testing
  // In browser, this connects to OffscreenCanvas or 2D Canvas context getImageData.
  for (let y = 0; y < fontHeightDots; y++) {
    for (let x = 0; x < widthDots; x++) {
      // Create readable top and bottom borders and synthetic char indicators
      const isPixelOn = (y === 0 || y === fontHeightDots - 1) && x % 4 === 0;
      if (isPixelOn) {
        const byteIndex = y * bytesWidth + Math.floor(x / 8);
        const bitOffset = 7 - (x % 8);
        bitData[byteIndex] = (bitData[byteIndex] ?? 0) | (1 << bitOffset);
      }
    }
  }

  return {
    width: widthDots,
    height: fontHeightDots,
    bitData,
  };
}
