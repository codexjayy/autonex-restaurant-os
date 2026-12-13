import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  await prisma.plan.upsert({
    where: { code: 'STARTER' },
    update: {
      name: 'Starter',
      monthlyPricePaise: 99900,
      yearlyPricePaise: 999000,
    },
    create: {
      code: 'STARTER',
      name: 'Starter',
      description: 'Built for small cafes & tiffin centers (up to 15 tables).',
      monthlyPricePaise: 99900,
      yearlyPricePaise: 999000,
      maxOutlets: 1,
      maxTables: 15,
      maxStaff: 8,
      trialDays: 14,
      graceDays: 3,
      featuresJson: [
        'Permanent Table QRs',
        'KDS Real-time Tickets',
        'GST Bills & Cash/UPI Tracking',
      ],
      isActive: true,
      sortOrder: 1,
    },
  });

  await prisma.plan.upsert({
    where: { code: 'GROWTH' },
    update: {
      name: 'Growth',
      monthlyPricePaise: 199900,
      yearlyPricePaise: 1999000,
    },
    create: {
      code: 'GROWTH',
      name: 'Growth',
      description:
        'Multi-course family restaurants with counter UPI QR settlement & multi-language KDS.',
      monthlyPricePaise: 199900,
      yearlyPricePaise: 1999000,
      maxOutlets: 1,
      maxTables: 40,
      maxStaff: 20,
      trialDays: 14,
      graceDays: 3,
      featuresJson: [
        'Everything in Starter',
        'Counter UPI QR & Split Payments',
        'PDF Receipts & Waiter Desk',
      ],
      isActive: true,
      sortOrder: 2,
    },
  });

  await prisma.plan.upsert({
    where: { code: 'PRO' },
    update: {
      name: 'Pro',
      monthlyPricePaise: 299900,
      yearlyPricePaise: 2999000,
    },
    create: {
      code: 'PRO',
      name: 'Pro',
      description: 'High-volume dining halls, food courts & multi-outlet franchises.',
      monthlyPricePaise: 299900,
      yearlyPricePaise: 2999000,
      maxOutlets: 3,
      maxTables: 100,
      maxStaff: 50,
      trialDays: 14,
      graceDays: 5,
      featuresJson: ['Everything in Growth', 'Priority Phone Support', 'Up to 3 Outlets'],
      isActive: true,
      sortOrder: 3,
    },
  });

  const plans = await prisma.plan.findMany({ orderBy: { sortOrder: 'asc' } });
  console.log(
    'Synchronized Plans in DB:',
    plans.map((p) => ({
      code: p.code,
      name: p.name,
      monthlyPaise: p.monthlyPricePaise,
      monthlyINR: `₹${p.monthlyPricePaise / 100}`,
      yearlyPaise: p.yearlyPricePaise,
      yearlyINR: `₹${p.yearlyPricePaise / 100}`,
      features: p.featuresJson,
    })),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
