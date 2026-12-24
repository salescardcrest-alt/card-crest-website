/* One-off verification, not part of the app: proves the Pay & Earn "open payment
   page" mechanism (js/pages/market.js dealPanel / data-open-store / openable)
   works for a non-Flipkart link exactly the way it works for Flipkart, since
   the code has no store-specific branching at all. Runs against the live site
   in ?demo=1 mode (fully local, no real signup, no backend writes). Deleted
   after use — this is a test, not a tool meant to stay in the repo. */
import { chromium } from 'playwright';

const BASE = 'https://www.cardcrest.in';

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  await page.addInitScript(() => {
    window.__opened = [];
    window.open = function (u) { window.__opened.push(u); return { closed: false, focus: function () {} }; };
  });

  await page.goto(BASE + '/signup?demo=1', { waitUntil: 'networkidle' });

  const email = 'verify-' + Date.now() + '@example.com';
  await page.fill('#s-name', 'Verify Test');
  await page.fill('#s-email', email);
  await page.fill('#s-mobile', '9000000001');
  await page.fill('#s-pw', 'Test@12345');
  await page.fill('#s-pw2', 'Test@12345');
  await page.check('#s-terms');
  await page.click('#signupForm button[type=submit]');
  await page.waitForFunction(() => window.CC && window.CC.Auth && window.CC.Auth.current(), { timeout: 10000 });
  console.log('signed up as', email);

  const AMAZON_URL = 'https://www.amazon.in/gp/cart/view.html?ref_=test_verification_123';

  const reqId = await page.evaluate((payUrl) => {
    var u = window.CC.Auth.current();
    var req = {
      id: 'verify-pay-' + Date.now(),
      module: 'PAY',
      status: 'ACCEPTED',
      buyerId: 'verify-buyer-fake',
      cardholderId: u.id,
      createdAt: new Date().toISOString(),
      paidAt: new Date().toISOString(),
      acceptedAt: new Date().toISOString(),
      acceptBy: new Date(Date.now() + 3600000).toISOString(),
      details: {
        platform: 'Amazon',
        payUrl: payUrl,
        listPrice: 2000, expectedPrice: 1800, offerWanted: 'Test instant discount', bank: 'any',
        address: { name: 'Test Buyer', line: '123 Test Street', area: 'Test Area', city: 'Bengaluru', state: 'Karnataka', pin: '560001' }
      },
      feeSnapshot: { discount: 200, reimbursement: 1800, fee: 90, total: 1890, holderFee: 90, holderReceives: 1890 }
    };
    window.CC.Store.insert('mkRequests', req);
    return req.id;
  }, AMAZON_URL);
  console.log('injected fake ACCEPTED Pay & Earn request', reqId, 'with platform=Amazon');

  await page.evaluate((id) => { window.CC.Router.go('/market/r/' + id); }, reqId);
  await page.waitForSelector('[data-open-store]', { timeout: 10000 });

  const attrUrl = await page.getAttribute('[data-open-store]', 'data-open-store');
  const plainLinkHref = await page.getAttribute('a[href*="amazon.in"]', 'href').catch(() => null);
  const buttonLabel = await page.textContent('[data-open-store]');

  await page.click('[data-open-store]');
  const opened = await page.evaluate(() => window.__opened);

  console.log('button label:', JSON.stringify(buttonLabel.trim()));
  console.log('data-open-store attribute:', attrUrl);
  console.log('plain "Payment page" link href:', plainLinkHref);
  console.log('window.open was called with:', JSON.stringify(opened));

  const pass = attrUrl === AMAZON_URL && opened.length === 1 && opened[0] === AMAZON_URL && plainLinkHref === AMAZON_URL;
  console.log(pass ? 'PASS: Amazon payment link opens correctly for the accepting cardholder, identically to how Flipkart would.' : 'FAIL: see values above.');

  await browser.close();
  process.exit(pass ? 0 : 1);
}

main().catch((err) => { console.error(err); process.exit(1); });
