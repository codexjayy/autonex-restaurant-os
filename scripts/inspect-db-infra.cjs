const fs = require('fs');
const { PrismaClient } = require('@prisma/client');

let adminUrl = process.env.DATABASE_ADMIN_URL;
if (!adminUrl && fs.existsSync('.env')) {
  const envText = fs.readFileSync('.env', 'utf8');
  const match = envText.match(/^DATABASE_ADMIN_URL=(.+)$/m);
  if (match) adminUrl = match[1].trim();
}

const prisma = new PrismaClient({
  datasources: { db: { url: adminUrl } },
});

async function main() {
  const [dbSize] = await prisma.$queryRawUnsafe(
    `SELECT pg_size_pretty(pg_database_size(current_database())) as size, pg_database_size(current_database()) as bytes;`,
  );
  const [dbVer] = await prisma.$queryRawUnsafe(`SELECT version() as ver;`);
  const tables = await prisma.$queryRawUnsafe(`
    SELECT table_name, 
           pg_size_pretty(pg_total_relation_size(quote_ident(table_name))) as total_size,
           (SELECT count(*) FROM information_schema.columns WHERE table_name = t.table_name) as col_count
    FROM information_schema.tables t
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY pg_total_relation_size(quote_ident(table_name)) DESC;
  `);

  const rlsPolicies = await prisma.$queryRawUnsafe(`
    SELECT tablename, policyname, permissive, roles, cmd
    FROM pg_policies
    WHERE schemaname = 'public'
    ORDER BY tablename, policyname;
  `);

  console.log('=== DATABASE INFRASTRUCTURE INSPECTION ===');
  console.log('PostgreSQL Version:', dbVer.ver.split(',')[0]);
  console.log('Database Size     :', dbSize.size, `(${dbSize.bytes} bytes)`);
  console.log('Table Count       :', tables.length);
  console.log('Top 10 Tables by Size:');
  tables.slice(0, 10).forEach((t, i) => {
    console.log(
      `  ${i + 1}. ${t.table_name.padEnd(30)} ${t.total_size.padStart(10)} (${t.col_count} cols)`,
    );
  });
  console.log('RLS Policies Count:', rlsPolicies.length);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
