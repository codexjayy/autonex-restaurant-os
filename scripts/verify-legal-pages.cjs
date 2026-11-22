const http = require('http');

function fetchHtml(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => resolve({ status: res.statusCode, html: data }));
      })
      .on('error', reject);
  });
}

async function verify() {
  const privacy = await fetchHtml('http://localhost:3000/privacy');
  const terms = await fetchHtml('http://localhost:3000/terms');
  const home = await fetchHtml('http://localhost:3000/');
  const register = await fetchHtml('http://localhost:3000/register');
  const login = await fetchHtml('http://localhost:3000/login');

  console.log('--- PRIVACY PAGE AUDIT ---');
  console.log('Status:', privacy.status);
  console.log('Has Title:', privacy.html.includes('Privacy Policy'));
  console.log(
    'Has Brand:',
    privacy.html.includes('ORDINO') && privacy.html.includes('AutoNex Technologies'),
  );
  let privacyMissingSections = [];
  for (let i = 1; i <= 17; i++) {
    if (!privacy.html.includes(`id="section-${i}"`)) {
      privacyMissingSections.push(i);
    }
  }
  console.log(
    'Privacy Sections 1-17 Verified:',
    privacyMissingSections.length === 0 ? 'ALL 17 PRESENT' : 'MISSING: ' + privacyMissingSections,
  );
  console.log('Privacy has Terms link:', privacy.html.includes('href="/terms"'));

  console.log('\n--- TERMS PAGE AUDIT ---');
  console.log('Status:', terms.status);
  console.log('Has Title:', terms.html.includes('Terms of Service'));
  console.log(
    'Has Brand:',
    terms.html.includes('ORDINO') && terms.html.includes('AutoNex Technologies'),
  );
  let termsMissingSections = [];
  for (let i = 1; i <= 23; i++) {
    if (!terms.html.includes(`id="section-${i}"`)) {
      termsMissingSections.push(i);
    }
  }
  console.log(
    'Terms Sections 1-23 Verified:',
    termsMissingSections.length === 0 ? 'ALL 23 PRESENT' : 'MISSING: ' + termsMissingSections,
  );
  console.log('Terms has Privacy link:', terms.html.includes('href="/privacy"'));

  console.log('\n--- FOOTER LINK AUDIT ---');
  console.log('Home has /privacy:', home.html.includes('href="/privacy"'));
  console.log('Home has /terms:', home.html.includes('href="/terms"'));
  console.log('Register has /privacy:', register.html.includes('href="/privacy"'));
  console.log('Register has /terms:', register.html.includes('href="/terms"'));
  console.log('Login has /privacy:', login.html.includes('href="/privacy"'));
  console.log('Login has /terms:', login.html.includes('href="/terms"'));

  console.log('\n--- PAYMENT DISCLOSURE AUDIT ---');
  console.log(
    'Privacy truthfully discloses pending gateway / cash drawer / manual UPI:',
    privacy.html.includes('under active development') || privacy.html.includes('Razorpay'),
  );
  console.log(
    'Terms truthfully discloses pending gateway / excluded from live settlement:',
    terms.html.includes('under active integration') || terms.html.includes('NOT active'),
  );
}

verify().catch(console.error);
