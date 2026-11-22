const { PrismaClient } = require('@prisma/client');
const fs = require('fs');

const env = fs.readFileSync('.env', 'utf8');
const dbUrl = env.match(/^DATABASE_ADMIN_URL=(.+)$/m)[1].trim();
const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

async function check() {
  const users = await prisma.user.findMany({
    include: { memberships: { include: { outlet: true } } },
    take: 15,
  });
  console.log(
    JSON.stringify(
      users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        isSuperAdmin: u.isSuperAdmin,
        memberships: u.memberships.map((m) => ({
          membershipId: m.id,
          role: m.role,
          outletId: m.outletId,
          outletName: m.outlet?.name,
        })),
      })),
      null,
      2,
    ),
  );
  await prisma.$disconnect();
}

check();
