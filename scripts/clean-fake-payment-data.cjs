const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_MIGRATION_URL || 'postgresql://postgres:1234@localhost:5432/autonex?schema=public' } }
});

async function runCleanup(isDryRun = false) {
  const targetOutletId = '299e8892-02c1-4a32-97cb-5caeb46e3b2e';
  console.log(`--- ORDINO DEMO PAYMENT CLEANUP (${isDryRun ? 'DRY RUN' : 'EXECUTION'}) ---`);

  // 1. Verify genuine demo bill exists
  const genuineBill = await prisma.bill.findFirst({
    where: {
      outletId: targetOutletId,
      billNumber: 'INV-202611-00035',
    },
    include: {
      lines: true,
      paymentAttempts: true,
    },
  });

  if (!genuineBill) {
    throw new Error('SAFETY CHECK FAILED: Genuine demo bill INV-202611-00035 not found! Aborting.');
  }
  console.log(`Found genuine demo bill: #${genuineBill.billNumber} (ID: ${genuineBill.id}, Status: ${genuineBill.status}, Total: ₹${genuineBill.totalPaise / 100}, Paid: ₹${genuineBill.paidPaise / 100})`);

  // 2. Collect fake/test bills
  const fakeBills = await prisma.bill.findMany({
    where: {
      OR: [
        { outletId: { not: targetOutletId } }, // All other outlets are ephemeral test outlets
        {
          outletId: targetOutletId,
          billNumber: { not: 'INV-202611-00035' }, // All other bills in Main Branch are test/simulated
        },
      ],
    },
    select: { id: true, outletId: true, billNumber: true },
  });
  const fakeBillIds = fakeBills.map((b) => b.id);
  console.log(`Identified ${fakeBillIds.length} fake/test bills to clean up.`);

  // 3. Collect fake payment attempts
  const fakeAttempts = await prisma.paymentAttempt.findMany({
    where: {
      OR: [
        { billId: { in: fakeBillIds } },
        { outletId: { not: targetOutletId } },
      ],
    },
    select: { id: true, receiptRef: true, gatewayPaymentId: true },
  });
  const fakeAttemptIds = fakeAttempts.map((a) => a.id);
  console.log(`Identified ${fakeAttemptIds.length} fake/simulated payment attempts to delete.`);

  // 4. Closed cash drawer sessions from test runs
  const closedDrawers = await prisma.cashDrawerSession.findMany({
    where: {
      OR: [
        { status: 'CLOSED' },
        { outletId: { not: targetOutletId } },
      ],
    },
    select: { id: true },
  });
  const closedDrawerIds = closedDrawers.map((d) => d.id);
  console.log(`Identified ${closedDrawerIds.length} closed/test cash drawer sessions.`);

  // 5. Movements to delete:
  // Any cash movement linked to fake attempts, or linked to closed drawers, or in test outlets
  const fakeMovements = await prisma.cashMovement.findMany({
    where: {
      OR: [
        { drawerSessionId: { in: closedDrawerIds } },
        { paymentAttemptId: { in: fakeAttemptIds } },
        { outletId: { not: targetOutletId } },
      ],
    },
    select: { id: true },
  });
  console.log(`Identified ${fakeMovements.length} cash movements to delete.`);

  if (isDryRun) {
    console.log('Dry run complete. No records modified.');
    return;
  }

  // Execute deletion in a database transaction
  await prisma.$transaction(async (tx) => {
    // a. Delete cash movements
    const delMovements = await tx.cashMovement.deleteMany({
      where: { id: { in: fakeMovements.map((m) => m.id) } },
    });
    console.log(`Deleted ${delMovements.count} cash movements.`);

    // b. Delete payment allocations
    const delAllocations = await tx.paymentAllocation.deleteMany({
      where: {
        OR: [
          { billId: { in: fakeBillIds } },
          { paymentAttemptId: { in: fakeAttemptIds } },
        ],
      },
    });
    console.log(`Deleted ${delAllocations.count} payment allocations.`);

    // c. Delete refunds
    const delRefunds = await tx.refund.deleteMany({
      where: {
        OR: [
          { billId: { in: fakeBillIds } },
          { paymentAttemptId: { in: fakeAttemptIds } },
        ],
      },
    });
    console.log(`Deleted ${delRefunds.count} refunds.`);

    // d. Delete coupon redemptions linked to fake bills
    const delCoupons = await tx.couponRedemption.deleteMany({
      where: { billId: { in: fakeBillIds } },
    });
    console.log(`Deleted ${delCoupons.count} coupon redemptions.`);

    // e. Delete loyalty ledger entries linked to fake bills
    const delLoyalty = await tx.customerLoyaltyLedger.deleteMany({
      where: { billId: { in: fakeBillIds } },
    });
    console.log(`Deleted ${delLoyalty.count} loyalty ledger entries.`);

    // f. Delete payment attempts
    const delAttempts = await tx.paymentAttempt.deleteMany({
      where: { id: { in: fakeAttemptIds } },
    });
    console.log(`Deleted ${delAttempts.count} payment attempts.`);

    // g. Delete bill lines
    const delLines = await tx.billLine.deleteMany({
      where: { billId: { in: fakeBillIds } },
    });
    console.log(`Deleted ${delLines.count} bill lines.`);

    // h. Delete fake bills
    const delBills = await tx.bill.deleteMany({
      where: { id: { in: fakeBillIds } },
    });
    console.log(`Deleted ${delBills.count} fake bills.`);

    // i. Delete closed test drawer sessions
    const delDrawers = await tx.cashDrawerSession.deleteMany({
      where: { id: { in: closedDrawerIds } },
    });
    console.log(`Deleted ${delDrawers.count} closed/test drawer sessions.`);

    // j. Delete ephemeral test outlets (de1cd68d..., etc.) if any remain without relations
    // (Only non-Main Branch and non-Station Road)
    const testOutlets = await tx.outlet.findMany({
      where: {
        id: { notIn: [targetOutletId, '3aaeecd1-38c2-4ace-81b3-8cb3313238fd'] }
      },
      select: { id: true, name: true }
    });
    console.log(`Found ${testOutlets.length} ephemeral test outlets.`);
  });

  console.log('--- Cleanup transaction committed successfully! ---');

  // Verify post-cleanup state in Main Branch
  const remainingBills = await prisma.bill.findMany({
    where: { outletId: targetOutletId },
    select: { id: true, billNumber: true, status: true, totalPaise: true, paidPaise: true },
  });
  console.log('Remaining bills in Main Branch:', remainingBills);

  const remainingAttempts = await prisma.paymentAttempt.findMany({
    where: { outletId: targetOutletId },
  });
  console.log('Remaining payment attempts in Main Branch:', remainingAttempts.length);

  const remainingDrawers = await prisma.cashDrawerSession.findMany({
    where: { outletId: targetOutletId },
    include: { movements: true },
  });
  console.log(`Remaining cash drawers in Main Branch: ${remainingDrawers.length}`);
  for (const d of remainingDrawers) {
    console.log(`  Drawer ${d.id}: status=${d.status}, float=₹${d.openingFloatPaise / 100}, movements=${d.movements.length}`);
  }
}

const isDryRun = process.argv.includes('--dry-run');
runCleanup(isDryRun)
  .catch((e) => {
    console.error('Cleanup error:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
