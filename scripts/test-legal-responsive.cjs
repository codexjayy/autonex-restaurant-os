const { chromium } = require('../apps/web/node_modules/@playwright/test');
const fs = require('fs');
const path = require('path');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const viewports = [
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'laptop-1440', width: 1440, height: 900 },
  { name: 'laptop-1366', width: 1366, height: 768 },
  { name: 'tablet-1024', width: 1024, height: 768 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
];

const pages = [
  { path: '/privacy', name: 'privacy' },
  { path: '/terms', name: 'terms' },
];

async function run() {
  const screenshotDir = path.join(__dirname, '..', 'artifacts', 'legal-audit-screenshots');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const results = [];

  for (const pageInfo of pages) {
    for (const vp of viewports) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      const targetUrl = `http://localhost:3000${pageInfo.path}`;

      const response = await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 10000 });
      const status = response.status();

      // Check horizontal overflow
      const overflow = await page.evaluate(() => {
        const docWidth = document.documentElement.scrollWidth;
        const winWidth = window.innerWidth;
        const hasOverflow = docWidth > winWidth;

        let offendingElements = [];
        if (hasOverflow) {
          const all = document.querySelectorAll('*');
          for (const el of all) {
            const rect = el.getBoundingClientRect();
            if (rect.right > winWidth + 1) {
              offendingElements.push({
                tag: el.tagName,
                className: el.className,
                right: rect.right,
                winWidth: winWidth,
              });
              if (offendingElements.length >= 5) break;
            }
          }
        }
        return { docWidth, winWidth, hasOverflow, offendingElements };
      });

      // Take screenshot
      const shotPath = path.join(screenshotDir, `${pageInfo.name}-${vp.name}.png`);
      await page.screenshot({ path: shotPath, fullPage: false });

      results.push({
        page: pageInfo.name,
        viewport: vp.name,
        width: vp.width,
        status,
        docWidth: overflow.docWidth,
        winWidth: overflow.winWidth,
        hasOverflow: overflow.hasOverflow,
        offendingElements: overflow.offendingElements,
      });

      await page.close();
    }
  }

  // Cross link check
  const testPage = await browser.newPage();
  await testPage.goto('http://localhost:3000/terms');
  await testPage.click('a[href="/privacy"]');
  await testPage.waitForURL('**/privacy');
  const onPrivacy = testPage.url().includes('/privacy');

  await testPage.click('a[href="/terms"]');
  await testPage.waitForURL('**/terms');
  const onTerms = testPage.url().includes('/terms');

  // Test anchor click
  await testPage.click('a[href="#section-10"]');
  const hash = await testPage.evaluate(() => window.location.hash);

  await browser.close();

  console.log('=== RESPONSIVENESS AND OVERFLOW AUDIT RESULTS ===');
  console.table(results);
  console.log('\nCross-link test (Terms -> Privacy):', onPrivacy ? 'PASS' : 'FAIL');
  console.log('Cross-link test (Privacy -> Terms):', onTerms ? 'PASS' : 'FAIL');
  console.log('TOC Anchor Click test (#section-10):', hash === '#section-10' ? 'PASS' : 'FAIL');

  const anyOverflow = results.some((r) => r.hasOverflow);
  console.log(
    '\nOVERALL OVERFLOW CHECK:',
    anyOverflow ? 'FAILED - OVERFLOW DETECTED' : 'PASSED - ZERO HORIZONTAL OVERFLOW',
  );
}

run().catch(console.error);
