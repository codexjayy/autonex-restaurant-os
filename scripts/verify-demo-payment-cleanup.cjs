const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient({
  datasources: {
    db: {
      url:
        process.env.DATABASE_MIGRATION_URL ||
        'postgresql://postgres:1234@localhost:5432/autonex?schema=public',
    },
  },
});

async function verify() {
  console.log('====================================================');
  console.log('   ORDINO — DEMO PAYMENT CLEANUP VERIFICATION       ');
  console.log('====================================================\n');

  const targetOutletId = '299e8892-02c1-4a32-97cb-5caeb46e3b2e'; // Main Branch
  let passedChecks = 0;
  let totalChecks = 0;

  function assert(condition, message) {
    totalChecks++;
    if (condition) {
      console.log(`[PASS] Check ${totalChecks}: ${message}`);
      passedChecks++;
    } else {
      console.error(`[FAIL] Check ${totalChecks}: ${message}`);
      process.exitCode = 1;
    }
  }

  // 1. Verify zero synthetic bills in database
  const syntheticBills = await prisma.bill.findMany({
    where: {
      OR: [
        { billNumber: { startsWith: 'SPAM-' } },
        { billNumber: { startsWith: 'REFUND-' } },
        { billNumber: { startsWith: 'DUP-' } },
        { billNumber: { startsWith: 'LOYALTY-' } },
        { billNumber: { startsWith: 'GUEST-' } },
        { billNumber: { startsWith: 'BILL-' } },
      ],
    },
  });
  assert(
    syntheticBills.length === 0,
    `Zero synthetic test bills exist in database (found: ${syntheticBills.length})`,
  );

  // 2. Verify zero simulated pilot bills (INV-00001 to INV-00034)
  const simulatedBills = await prisma.bill.findMany({
    where: {
      billNumber: {
        in: Array.from({ length: 34 }, (_, i) => `INV-202611-${String(i + 1).padStart(5, '0')}`),
      },
    },
  });
  assert(
    simulatedBills.length === 0,
    `Zero simulated pilot bills exist in database (found: ${simulatedBills.length})`,
  );

  // 3. Verify Table T01 genuine demo bill exists with exact OPEN • DUE status
  const genuineBill = await prisma.bill.findFirst({
    where: {
      outletId: targetOutletId,
      billNumber: 'INV-202611-00035',
    },
    include: {
      lines: true,
      paymentAttempts: true,
      allocations: true,
      session: {
        include: {
          table: true,
          orders: {
            include: { items: true },
          },
        },
      },
    },
  });

  assert(!!genuineBill, 'Genuine demo bill INV-202611-00035 exists for Table T01');
  if (genuineBill) {
    assert(genuineBill.status === 'OPEN', `Bill status is OPEN (status: ${genuineBill.status})`);
    assert(
      genuineBill.totalPaise === 107100,
      `Bill total is ₹1,071.00 (totalPaise: ${genuineBill.totalPaise})`,
    );
    assert(genuineBill.paidPaise === 0, `Bill paid is ₹0.00 (paidPaise: ${genuineBill.paidPaise})`);
    const balanceDue = genuineBill.totalPaise - genuineBill.paidPaise;
    assert(balanceDue === 107100, `Balance due is genuinely ₹1,071.00 (due: ₹${balanceDue / 100})`);
    assert(
      genuineBill.lines.length === 5,
      `Bill has 5 item lines (lines count: ${genuineBill.lines.length})`,
    );
    assert(
      genuineBill.paymentAttempts.length === 0,
      `Bill has exactly 0 payment attempts (count: ${genuineBill.paymentAttempts.length})`,
    );
    assert(
      genuineBill.allocations.length === 0,
      `Bill has exactly 0 payment allocations (count: ${genuineBill.allocations.length})`,
    );
    assert(
      genuineBill.session?.table?.tableNumber === 'T01',
      `Session is mapped to Table T01 (table: ${genuineBill.session?.table?.tableNumber})`,
    );
    assert(
      genuineBill.session?.orders?.length === 2,
      `Session has 2 orders (orders count: ${genuineBill.session?.orders?.length})`,
    );
  }

  // 4. Verify total payment attempts in database
  const totalAttempts = await prisma.paymentAttempt.count();
  assert(
    totalAttempts === 0,
    `Zero fake payment attempts remain in database (total: ${totalAttempts})`,
  );

  // 5. Verify total payment allocations in database
  const totalAllocations = await prisma.paymentAllocation.count();
  assert(
    totalAllocations === 0,
    `Zero fake payment allocations remain in database (total: ${totalAllocations})`,
  );

  // 6. Verify total refunds in database
  const totalRefunds = await prisma.refund.count();
  assert(totalRefunds === 0, `Zero fake refunds remain in database (total: ${totalRefunds})`);

  // 7. Verify cash drawer state in Main Branch
  const cashDrawers = await prisma.cashDrawerSession.findMany({
    where: { outletId: targetOutletId },
    include: { movements: true },
  });
  assert(
    cashDrawers.length === 1,
    `Exactly 1 cash drawer session exists in Main Branch (count: ${cashDrawers.length})`,
  );
  if (cashDrawers.length > 0) {
    const cd = cashDrawers[0];
    assert(cd.status === 'OPEN', `Drawer session is OPEN (status: ${cd.status})`);
    assert(
      cd.openingFloatPaise === 200000,
      `Opening float is ₹2,000.00 (openingFloatPaise: ${cd.openingFloatPaise})`,
    );
    assert(
      cd.movements.length === 0,
      `Drawer has 0 fake movements (movements: ${cd.movements.length})`,
    );
  }

  // 8. Verify total tables and QR tokens in Main Branch
  const tables = await prisma.restaurantTable.findMany({
    where: { outletId: targetOutletId, isActive: true },
    include: { qrTokens: true },
    orderBy: { tableNumber: 'asc' },
  });
  assert(
    tables.length === 10,
    `All 10 demo dining tables (T01-T10) preserved (count: ${tables.length})`,
  );
  const activeQrCount = tables.filter((t) => t.qrTokens && t.qrTokens.length > 0).length;
  assert(activeQrCount === 10, `All 10 tables have active QR tokens (count: ${activeQrCount})`);

  // 9. Verify Indian menu preserved
  const menuItems = await prisma.menuItem.count({
    where: { outletId: targetOutletId, isActive: true },
  });
  assert(menuItems >= 40, `Full Indian restaurant menu preserved (active items: ${menuItems})`);

  const categories = await prisma.category.count({
    where: { outletId: targetOutletId, isActive: true },
  });
  assert(categories === 8, `All 8 active menu categories preserved (count: ${categories})`);

  // 10. Verify staff accounts preserved
  const staff = await prisma.membership.findMany({
    where: { outletId: targetOutletId, isActive: true },
    include: { user: true },
  });
  assert(
    staff.length >= 6,
    `Staff accounts preserved (owner + 5 waiters) (count: ${staff.length})`,
  );

  console.log(`\n====================================================`);
  console.log(`   CHECKS COMPLETED: ${passedChecks}/${totalChecks} PASSED   `);
  console.log('====================================================\n');
}

verify()
  .catch((e) => {
    console.error('Verification error:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
