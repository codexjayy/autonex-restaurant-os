const { chromium } = require('../apps/web/node_modules/@playwright/test');
const fs = require('fs');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const env = {};
fs.readFileSync('.env', 'utf8')
  .split('\n')
  .forEach((l) => {
    const [k, ...v] = l.split('=');
    if (k && !k.startsWith('#')) env[k.trim()] = v.join('=').trim();
  });

async function main() {
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const page = await browser.newPage();
  const failedRequests = [];
  const consoleErrors = [];

  page.on('requestfailed', (req) =>
    failedRequests.push({ url: req.url(), failure: req.failure() }),
  );
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  console.log('Navigating to http://localhost:3000/login ...');
  await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });

  console.log('Testing direct in-browser API call to http://localhost:4000/api/v1/health ...');
  const healthResult = await page.evaluate(async () => {
    try {
      const res = await fetch('http://localhost:4000/api/v1/health');
      const data = await res.json();
      return { ok: res.ok, status: res.status, data };
    } catch (err) {
      return { error: err.message };
    }
  });
  console.log('Health check result:', healthResult);

  console.log('Submitting login form with dev owner credentials...');
  await page.fill('input#email', env.DEV_OWNER_EMAIL);
  await page.fill('input#password', env.DEV_OWNER_PASSWORD);
  await page.click('button[data-testid="login-submit"]');

  await page.waitForTimeout(4000);
  console.log('Current URL after submit:', page.url());

  const errorBanner = await page.$('[data-testid="login-error"]');
  if (errorBanner) {
    const errText = await errorBanner.innerText();
    console.log('Login error displayed on page:', errText);
  } else {
    console.log('Login succeeded! (No error banner displayed)');
  }

  console.log('Total failed network requests:', failedRequests.length);
  if (failedRequests.length > 0) console.log(failedRequests);

  console.log('Console errors captured:', consoleErrors.length);
  if (consoleErrors.length > 0) console.log(consoleErrors);

  await browser.close();
}

main().catch(console.error);
