const { PrismaClient } = require('@prisma/client');
const fs = require('fs');

const env = {};
fs.readFileSync('.env', 'utf8')
  .split('\n')
  .forEach((line) => {
    const [k, ...v] = line.split('=');
    if (k && !k.startsWith('#')) env[k.trim()] = v.join('=').trim();
  });

const prismaApp = new PrismaClient({
  datasources: { db: { url: env.DATABASE_URL } },
});
const prismaAdmin = new PrismaClient({
  datasources: { db: { url: env.DATABASE_ADMIN_URL } },
});

async function main() {
  try {
    const adminOutlets = await prismaAdmin.outlet.count();
    const adminTenants = await prismaAdmin.tenant.count();
    const adminDishes = await prismaAdmin.menuItem.count();
    const adminUsers = await prismaAdmin.user.count();
    console.log('Admin DB stats (bypasses RLS):', {
      tenants: adminTenants,
      outlets: adminOutlets,
      dishes: adminDishes,
      users: adminUsers,
    });
  } catch (err) {
    console.error('Admin query failed:', err.message);
  } finally {
    await prismaApp.$disconnect();
    await prismaAdmin.$disconnect();
  }
}

main();
