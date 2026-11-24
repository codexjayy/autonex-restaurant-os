import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EscPosBuilder,
  generateThermalReceiptEscPos,
  generateThermalKotEscPos,
  generateCashDrawerKickCommand,
  generateThermalZReportEscPos,
  rasterizeTextToMonochromeBitmap,
  ESC,
  GS,
} from './escpos';

test('EscPosBuilder generates correct binary sequences for thermal formatting', () => {
  const builder = new EscPosBuilder();
  builder.init();
  builder.bold(true);
  builder.text('ORDINO');
  builder.bold(false);
  builder.alignCenter();
  builder.cutPaper(true);

  const bytes = builder.build();
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 0);

  // Check ESC @ init (0x1B, 0x40)
  assert.equal(bytes[0], ESC);
  assert.equal(bytes[1], 0x40);

  // Check Paper cut (0x1D, 0x56, 66, 0x00)
  const cutIndex = bytes.indexOf(0x56);
  assert.ok(cutIndex > 0);
  assert.equal(bytes[cutIndex - 1], GS);
  assert.equal(bytes[cutIndex + 1], 66);
});

test('generateCashDrawerKickCommand produces valid ESC p RJ11 solenoid byte pulse', () => {
  const kickPin0 = generateCashDrawerKickCommand(0);
  assert.equal(kickPin0[0], ESC);
  assert.equal(kickPin0[1], 0x40); // init
  assert.equal(kickPin0[2], ESC);
  assert.equal(kickPin0[3], 0x70); // 'p'
  assert.equal(kickPin0[4], 0); // pin 2
  assert.equal(kickPin0[5], 25); // t1 (50ms / 2)
  assert.equal(kickPin0[6], 250); // t2 (500ms / 2)

  const kickPin1 = generateCashDrawerKickCommand(1);
  assert.equal(kickPin1[4], 1); // pin 5
});

test('generateThermalReceiptEscPos builds complete 80mm GST Tax Invoice with UPI QR code', () => {
  const receiptBytes = generateThermalReceiptEscPos(
    {
      restaurantName: 'ORDINO BISTRO',
      tagline: 'Best Craft Food & Coffee',
      addressLines: ['Shop 12, Connaught Place', 'New Delhi - 110001'],
      gstin: '07AAAAA0000A1Z5',
      fssaiNumber: '10020011000222',
      phone: '+91 98765 43210',
      invoiceNumber: 'INV-2026-0042',
      dateTime: '2026-11-23 13:45',
      tableNumber: 'T-04',
      tokenNumber: '42',
      orderType: 'DINE_IN',
      waiterName: 'Ramesh',
      lines: [
        { name: 'Paneer Tikka Roll', quantity: 2, ratePaise: 25000, amountPaise: 50000 },
        { name: 'Cold Brew Coffee', quantity: 1, ratePaise: 18000, amountPaise: 18000 },
      ],
      subtotalPaise: 68000,
      discountPaise: 5000,
      discountReason: 'HAPPY50',
      cgstPaise: 1575,
      sgstPaise: 1575,
      serviceChargePaise: 3150,
      roundOffPaise: 0,
      totalPaise: 69300,
      paymentMode: 'UPI',
      upiQrString: 'upi://pay?pa=ordino@icici&pn=ORDINO&am=693.00&cu=INR',
      footerMessage: 'Thank you for your visit!',
    },
    '80mm',
  );

  assert.ok(receiptBytes.length > 200);

  // Convert buffer to ASCII string to verify text presence
  const text = Buffer.from(receiptBytes).toString('latin1');
  assert.ok(text.includes('ORDINO BISTRO'));
  assert.ok(text.includes('TAX INVOICE'));
  assert.ok(text.includes('INV-2026-0042'));
  assert.ok(text.includes('07AAAAA0000A1Z5'));
  assert.ok(text.includes('Paneer Tikka Roll'));
  assert.ok(text.includes('CGST (2.5%)'));
  assert.ok(text.includes('SGST (2.5%)'));
  assert.ok(text.includes('TOTAL AMOUNT'));
});

test('generateThermalReceiptEscPos supports 58mm roll width format cleanly', () => {
  const receipt58 = generateThermalReceiptEscPos(
    {
      restaurantName: 'ORDINO QUICK CAFE',
      addressLines: ['Food Court, Metro Station'],
      invoiceNumber: 'CNT-101',
      dateTime: '2026-11-23 14:00',
      orderType: 'COUNTER',
      tokenNumber: '101',
      lines: [{ name: 'Masala Chai', quantity: 2, ratePaise: 4000, amountPaise: 8000 }],
      subtotalPaise: 8000,
      cgstPaise: 200,
      sgstPaise: 200,
      totalPaise: 8400,
      paymentMode: 'CASH',
      amountTenderedPaise: 10000,
      changeDuePaise: 1600,
    },
    '58mm',
  );

  assert.ok(receipt58.length > 100);
  const text = Buffer.from(receipt58).toString('latin1');
  assert.ok(text.includes('ORDINO QUICK CAFE'));
  assert.ok(text.includes('Masala Chai x2'));
  assert.ok(text.includes('Tendered Cash:'));
});

test('generateThermalKotEscPos builds regular, duplicate and cancelled kitchen tickets', () => {
  // 1. Regular KOT
  const kotBytes = generateThermalKotEscPos(
    {
      outletName: 'ORDINO MAIN',
      kotNumber: 15,
      roundNumber: 1,
      station: 'MAIN_KITCHEN',
      orderType: 'DINE_IN',
      tableNumber: 'T-02',
      waiterName: 'Suresh',
      dateTime: '2026-11-23 13:50',
      items: [
        { name: 'Butter Chicken', quantity: 1, notes: 'Medium Spicy' },
        { name: 'Garlic Naan', quantity: 3 },
      ],
    },
    '80mm',
  );
  const kotText = Buffer.from(kotBytes).toString('latin1');
  assert.ok(kotText.includes('KOT #15'));
  assert.ok(kotText.includes('Butter Chicken'));
  assert.ok(kotText.includes('STATION: [ MAIN_KITCHEN ]'));

  // 2. Duplicate KOT
  const dupKot = generateThermalKotEscPos({
    outletName: 'ORDINO MAIN',
    kotNumber: 15,
    isDuplicate: true,
    station: 'MAIN_KITCHEN',
    orderType: 'DINE_IN',
    dateTime: '2026-11-23 13:55',
    items: [{ name: 'Butter Chicken', quantity: 1 }],
  });
  const dupText = Buffer.from(dupKot).toString('latin1');
  assert.ok(dupText.includes('*** DUPLICATE KOT ***'));

  // 3. Cancelled KOT
  const cancelledKot = generateThermalKotEscPos({
    outletName: 'ORDINO MAIN',
    kotNumber: 15,
    isCancelled: true,
    cancellationReason: 'Guest changed mind',
    station: 'MAIN_KITCHEN',
    orderType: 'DINE_IN',
    dateTime: '2026-11-23 13:58',
    items: [{ name: 'Butter Chicken', quantity: 1 }],
  });
  const cancelText = Buffer.from(cancelledKot).toString('latin1');
  assert.ok(cancelText.includes('*** CANCELLED / VOID ***'));
  assert.ok(cancelText.includes('Reason: Guest changed mind'));
});

test('generateThermalZReportEscPos builds complete end-of-day drawer summary', () => {
  const zBytes = generateThermalZReportEscPos(
    {
      outletName: 'ORDINO RESTAURANT',
      date: '2026-11-23',
      reportNumber: 'Z-2026-1123',
      openedAt: '10:00 AM',
      closedAt: '11:30 PM',
      cashierName: 'Amit Verma',
      startingFloatPaise: 500000,
      cashSalesPaise: 2540000,
      upiSalesPaise: 4210000,
      cardSalesPaise: 1850000,
      totalSalesPaise: 8600000,
      paidOutPaise: 200000,
      expectedCashPaise: 2840000,
      actualCashPaise: 2840000,
      cashDifferencePaise: 0,
      orderCount: 84,
      coversCount: 210,
    },
    '80mm',
  );

  const zText = Buffer.from(zBytes).toString('latin1');
  assert.ok(zText.includes('DAILY CASH DRAWER Z-REPORT'));
  assert.ok(zText.includes('DRAWER RECONCILIATION'));
  assert.ok(zText.includes('Expected Cash in Drawer:'));
  assert.ok(zText.includes('Amit Verma'));
});

test('rasterizeTextToMonochromeBitmap formats 1-bit bitmap for Indian regional font fallback', () => {
  const raster = rasterizeTextToMonochromeBitmap('नमस्ते / નમસ્તે', 384, 24);
  assert.equal(raster.width, 384);
  assert.equal(raster.height, 24);
  assert.equal(raster.bitData.length, (384 / 8) * 24);

  const builder = new EscPosBuilder();
  builder.printRasterBitImage(raster.width, raster.height, raster.bitData);
  const stream = builder.build();

  // Find GS v 0 (0x1D, 0x76, 0x30)
  const gsIndex = stream.indexOf(GS, 2);
  assert.ok(gsIndex !== -1, 'GS v 0 command must be present');
  assert.equal(stream[gsIndex], GS);
  assert.equal(stream[gsIndex + 1], 0x76);
  assert.equal(stream[gsIndex + 2], 0x30);
});
