const fs = require('fs');
const http = require('http');
const { PrismaClient } = require('@prisma/client');

let adminUrl = process.env.DATABASE_ADMIN_URL;
if (!adminUrl && fs.existsSync('.env')) {
  const envText = fs.readFileSync('.env', 'utf8');
  const match = envText.match(/^DATABASE_ADMIN_URL=(.+)$/m);
  if (match) adminUrl = match[1].trim();
}

const prisma = new PrismaClient({
  datasources: {
    db: { url: adminUrl },
  },
});

function getJson(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: 'GET',
        headers: { Accept: 'application/json', ...headers },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(raw) });
          } catch (e) {
            resolve({ status: res.statusCode, headers: res.headers, raw });
          }
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

function postJson(url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const data = JSON.stringify(body);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          ...headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(raw) });
          } catch (e) {
            resolve({ status: res.statusCode, headers: res.headers, raw });
          }
        });
      },
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function main() {
  console.log('=== STARTING BRANDED DIGITAL MENU END-TO-END VERIFICATION ===\n');

  // 1. Locate Table T1
  const table = await prisma.restaurantTable.findFirst({
    where: { tableNumber: 'T1', isActive: true },
    include: { outlet: true, tenant: true },
  });

  if (!table) throw new Error('Table T1 not found');
  console.log(
    `[PASS] Located active Table ${table.tableNumber} (${table.id}) at Outlet: ${table.outlet.name}`,
  );

  // Ensure clean table session state
  await prisma.diningSession.updateMany({
    where: { tableId: table.id, status: { not: 'CLOSED' } },
    data: { status: 'CLOSED', closedAt: new Date() },
  });

  // 2. Set rich restaurant branding
  console.log('\n--- 2. Configuring Outlet Branding Settings ---');
  await prisma.outletSettings.upsert({
    where: { outletId: table.outletId },
    create: {
      tenantId: table.tenantId,
      outletId: table.outletId,
      coverImageUrl: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4',
      description: 'Authentic pure vegetarian cuisine crafted with farm-fresh organic produce.',
      openingHours: '11:00 AM - 11:30 PM',
      isPureVeg: true,
      themeColor: '#16a34a',
      socialLinksJson: {
        instagram: 'https://instagram.com/swagat_dining',
        facebook: 'https://facebook.com/swagat_dining',
      },
    },
    update: {
      coverImageUrl: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4',
      description: 'Authentic pure vegetarian cuisine crafted with farm-fresh organic produce.',
      openingHours: '11:00 AM - 11:30 PM',
      isPureVeg: true,
      themeColor: '#16a34a',
      socialLinksJson: {
        instagram: 'https://instagram.com/swagat_dining',
        facebook: 'https://facebook.com/swagat_dining',
      },
    },
  });
  console.log(
    '[PASS] Outlet branding saved: Cover Banner, Description, Opening Hours, Pure Veg=true, Theme Color, Social Links',
  );

  const rawToken = 'vU6yGPiHWJMk4cpOGCb_RuOowMyqoDAv22DSnqneByc';

  // 3. Setup Category with Translations
  console.log('\n--- 3. Configuring Category with Hindi/Gujarati Translations ---');
  let category = await prisma.category.findFirst({
    where: { tenantId: table.tenantId, outletId: table.outletId, name: 'Starters' },
  });
  if (!category) {
    category = await prisma.category.create({
      data: {
        tenantId: table.tenantId,
        outletId: table.outletId,
        name: 'Starters',
        description: 'Tandoor grilled delicacies and royal starters',
        sortOrder: 1,
        translationsJson: {
          hi: { name: 'शेफ स्पेशल और तंदूर', description: 'कोयले पर भुने हुए लजीज व्यंजन' },
          gu: { name: 'શેફ સ્પેશ્યલ અને તંદૂર', description: 'કોલસા પર શેકેલી સ્વાદિષ્ટ વાનગીઓ' },
        },
      },
    });
  } else {
    category = await prisma.category.update({
      where: { id: category.id },
      data: {
        description: 'Tandoor grilled delicacies and royal starters',
        translationsJson: {
          hi: { name: 'शेफ स्पेशल और तंदूर', description: 'कोयले पर भुने हुए लजीज व्यंजन' },
          gu: { name: 'શેફ સ્પેશ્યલ અને તંદૂર', description: 'કોલસા પર શેકેલી સ્વાદિષ્ટ વાનગીઓ' },
        },
      },
    });
  }
  console.log(`[PASS] Category "${category.name}" updated with Hindi and Gujarati translations.`);

  // 4. Setup Food Item with Badges, Strike-through Discount & Multilingual Translations
  console.log('\n--- 4. Creating Food Item with Promotional Badges & Discount ---');
  let dish = await prisma.menuItem.findFirst({
    where: { tenantId: table.tenantId, name: 'Paneer Tikka Angara' },
  });

  if (!dish) {
    dish = await prisma.menuItem.create({
      data: {
        tenantId: table.tenantId,
        outletId: table.outletId,
        categoryId: category.id,
        name: 'Paneer Tikka Angara',
        description:
          'Cottage cheese cubes marinated in fiery tandoori masala and grilled on red-hot coals.',
        dietaryType: 'VEG',
        basePricePaise: 26000, // ₹260
        originalPricePaise: 32000, // ₹320 (Save ₹60 strike-through discount!)
        prepTimeMinutes: 18,
        inStock: true,
        isActive: true,
        isBestseller: true,
        isChefSpecial: true,
        isRecommended: true,
        isTodaySpecial: false,
        allergens: 'Dairy, Mustard',
        translationsJson: {
          hi: {
            name: 'पनीर टिक्का अंगारा',
            description: 'दही और अंगारा मसालों में मैरीनेट किया हुआ तंदूरी पनीर।',
          },
          gu: {
            name: 'પનીર ટીક્કા અંગારા',
            description: 'કોલસા પર શેકેલું મસાલેદાર અને સ્વાદિષ્ટ પનીર.',
          },
        },
      },
    });
  } else {
    dish = await prisma.menuItem.update({
      where: { id: dish.id },
      data: {
        outletId: table.outletId,
        categoryId: category.id,
        basePricePaise: 26000,
        originalPricePaise: 32000,
        prepTimeMinutes: 18,
        inStock: true,
        isActive: true,
        isBestseller: true,
        isChefSpecial: true,
        isRecommended: true,
        isTodaySpecial: false,
        allergens: 'Dairy, Mustard',
        translationsJson: {
          hi: {
            name: 'पनीर टिक्का अंगारा',
            description: 'दही और अंगारा मसालों में मैरीनेट किया हुआ तंदूरी पनीर।',
          },
          gu: {
            name: 'પનીર ટીક્કા અંગારા',
            description: 'કોલસા પર શેકેલું મસાલેદાર અને સ્વાદિષ્ટ પનીર.',
          },
        },
      },
    });
  }
  console.log(
    `[PASS] Dish "${dish.name}" configured: Selling ₹${dish.basePricePaise / 100}, Original ₹${dish.originalPricePaise / 100}, Bestseller=true, ChefSpecial=true, Allergens="${dish.allergens}"`,
  );

  // 5. Test Public QR Endpoint
  console.log('\n--- 5. Querying GET /api/v1/public/qr/:token ---');
  const qrRes = await getJson(`http://localhost:4000/api/v1/public/qr/${rawToken}`);
  if (qrRes.status !== 200) {
    throw new Error(
      `Failed to resolve public QR menu: HTTP ${qrRes.status} ${JSON.stringify(qrRes.data)}`,
    );
  }

  const { restaurant, categories } = qrRes.data;
  console.log('[PASS] HTTP 200 OK from Public QR API.');

  console.log('\nValidating Restaurant Identity & Branding:');
  console.log(`  - Outlet Name: "${restaurant.outletName}"`);
  console.log(`  - Pure Veg Badge: ${restaurant.isPureVeg}`);
  console.log(`  - Cover Image: ${restaurant.coverImageUrl ? 'Configured' : 'Missing'}`);
  console.log(`  - Description: "${restaurant.description}"`);
  console.log(`  - Opening Hours: "${restaurant.openingHours}"`);
  console.log(`  - Theme Color: "${restaurant.themeColor}"`);
  console.log(`  - Social Links: ${JSON.stringify(restaurant.socialLinks)}`);

  if (!restaurant.isPureVeg) throw new Error('Expected isPureVeg to be true');
  if (!restaurant.coverImageUrl) throw new Error('Expected coverImageUrl to be returned');
  if (!restaurant.openingHours) throw new Error('Expected openingHours to be returned');
  if (restaurant.themeColor !== '#16a34a') throw new Error('Expected themeColor to be #16a34a');

  const returnedCat = categories.find((c) => c.id === category.id);
  if (!returnedCat) throw new Error('Category not found in public menu response');
  console.log('\nValidating Category & Multilingual Data:');
  console.log(`  - Category Name: "${returnedCat.name}"`);
  console.log(`  - Hindi Name: "${returnedCat.translationsJson?.hi?.name}"`);
  console.log(`  - Gujarati Name: "${returnedCat.translationsJson?.gu?.name}"`);

  const returnedDish = returnedCat.menuItems.find((i) => i.id === dish.id);
  if (!returnedDish) throw new Error('Dish not found in category items');
  console.log('\nValidating Dish Badges, Discounts & Translations:');
  console.log(`  - Dish Name: "${returnedDish.name}"`);
  console.log(`  - Selling Price: ₹${returnedDish.basePricePaise / 100}`);
  console.log(
    `  - Original Price: ₹${returnedDish.originalPricePaise / 100} (Discount: Save ₹${(returnedDish.originalPricePaise - returnedDish.basePricePaise) / 100})`,
  );
  console.log(
    `  - Badges: Bestseller=${returnedDish.isBestseller}, ChefSpecial=${returnedDish.isChefSpecial}, Recommended=${returnedDish.isRecommended}`,
  );
  console.log(`  - Allergens: "${returnedDish.allergens}"`);
  console.log(
    `  - Hindi Translation: "${returnedDish.translationsJson?.hi?.name}" - "${returnedDish.translationsJson?.hi?.description}"`,
  );
  console.log(
    `  - Gujarati Translation: "${returnedDish.translationsJson?.gu?.name}" - "${returnedDish.translationsJson?.gu?.description}"`,
  );

  if (returnedDish.originalPricePaise !== 32000) throw new Error('originalPricePaise mismatch');
  if (!returnedDish.isBestseller || !returnedDish.isChefSpecial || !returnedDish.isRecommended) {
    throw new Error('Promotional badge flags not returned properly');
  }
  if (returnedDish.allergens !== 'Dairy, Mustard') throw new Error('Allergens not returned');

  // 6. Test Out-of-Stock Protection
  console.log('\n--- 6. Testing Out-of-Stock Protection ---');
  await prisma.menuItem.update({
    where: { id: dish.id },
    data: { inStock: false },
  });

  const orderRes = await postJson(
    `http://localhost:4000/api/v1/public/qr/${rawToken}/orders`,
    {
      items: [{ menuItemId: dish.id, quantity: 1, selectedOptionIds: [] }],
      expectedSubtotalPaise: 26000,
    },
    { 'Idempotency-Key': `test-stock-${Date.now()}` },
  );

  console.log(
    `  - Order submission attempt: HTTP ${orderRes.status}, Code: "${orderRes.data?.code}", Message: "${orderRes.data?.message}"`,
  );
  if (
    (orderRes.status !== 400 && orderRes.status !== 409) ||
    orderRes.data?.code !== 'OUT_OF_STOCK'
  ) {
    throw new Error(`Expected OUT_OF_STOCK error, got: ${JSON.stringify(orderRes.data)}`);
  }
  console.log('[PASS] Out-of-stock item strictly rejected by order processing service.');

  // Restore inStock
  await prisma.menuItem.update({
    where: { id: dish.id },
    data: { inStock: true },
  });

  // 7. Test Printable Table QR PDF
  console.log('\n--- 7. Testing Printable Table QR PDF ---');

  // Obtain staff bearer token using DEV_OWNER credentials
  let ownerToken = null;
  if (fs.existsSync('.env')) {
    const envText = fs.readFileSync('.env', 'utf8');
    const emailMatch = envText.match(/^DEV_OWNER_EMAIL=(.+)$/m);
    const passMatch = envText.match(/^DEV_OWNER_PASSWORD=(.+)$/m);
    if (emailMatch && passMatch) {
      const loginRes = await postJson('http://localhost:4000/api/v1/auth/login', {
        identifier: emailMatch[1].trim(),
        password: passMatch[1].trim(),
      });
      if (loginRes.data?.accessToken) {
        ownerToken = loginRes.data.accessToken;
      }
    }
  }

  const pdfRes = await new Promise((resolve, reject) => {
    const parsed = new URL(`http://localhost:4000/api/v1/tables/${table.id}/qr-pdf`);
    const headers = ownerToken ? { Authorization: `Bearer ${ownerToken}` } : {};
    http
      .get(
        {
          hostname: parsed.hostname,
          port: parsed.port,
          path: parsed.pathname + parsed.search,
          headers,
        },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const buf = Buffer.concat(chunks);
            resolve({ status: res.statusCode, headers: res.headers, buffer: buf });
          });
        },
      )
      .on('error', reject);
  });

  console.log(`  - Status: HTTP ${pdfRes.status}`);
  console.log(`  - Content-Type: ${pdfRes.headers['content-type']}`);
  console.log(`  - PDF Size: ${pdfRes.buffer.length} bytes`);
  const isPdf = pdfRes.buffer.slice(0, 4).toString() === '%PDF';
  console.log(`  - Valid PDF Format: ${isPdf}`);
  if (pdfRes.status !== 200 || !isPdf) throw new Error('PDF generation failed');
  console.log('[PASS] Table QR PDF generated successfully with upgraded bilingual guidance.');

  console.log('\n======================================================');
  console.log('✅ ALL BRANDED DIGITAL MENU UPGRADE CHECKS PASSED 100%');
  console.log('======================================================');
}

main()
  .catch((err) => {
    console.error('\n[FAIL] Verification error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
