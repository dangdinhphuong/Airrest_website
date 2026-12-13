// Real Chrome UI smoke across AIRREST's public and local origins.
// No Google credentials or real OAuth transactions are used.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');

const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const evidenceDirectory = path.resolve(__dirname, '../../../docs/auth-google/evidence');
const targets = [
  { name: 'localhost', url: 'http://127.0.0.1:5174' },
  { name: 'production', url: 'https://airrest.dpdns.org' },
];
const devices = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
  { name: 'mobile-emulated', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];

async function main() {
  fs.mkdirSync(evidenceDirectory, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: chromePath });
  const outcomes = [];
  try {
    for (const target of targets) {
      for (const device of devices) {
        const result = { origin: target.url, viewport: device.name, status: 'FAIL' };
        const context = await browser.newContext({
          viewport: device.viewport,
          isMobile: device.isMobile,
          hasTouch: device.hasTouch,
        });
        const page = await context.newPage();
        const browserErrors = [];
        page.on('pageerror', (error) => browserErrors.push(error.message));
        page.on('console', (event) => { if (event.type() === 'error') browserErrors.push(event.text()); });
        try {
          const response = await page.goto(target.url + '/dang-nhap', {
            waitUntil: 'domcontentloaded',
            timeout: 30000,
          });
          if (response?.status() !== 200) throw new Error('Login HTTP ' + response?.status());
          await page.getByTestId('google-auth').waitFor({ state: 'visible' });
          await page.screenshot({
            path: path.join(evidenceDirectory, target.name + '-' + device.name + '.png'),
            fullPage: true,
          });
          await page.getByTestId('tab-register').click();
          await page.getByTestId('google-auth').waitFor({ state: 'visible' });
          await page.getByRole('button', { name: 'Nhân sự', exact: true }).click();
          if (await page.getByTestId('google-auth').count()) throw new Error('Google entry offered to staff');

          await page.goto(target.url + '/auth/callback?error=access_denied', { waitUntil: 'domcontentloaded' });
          const canceled = await page.locator('[role=alert]').first().textContent();
          if (!canceled?.includes('hủy đăng nhập Google')) throw new Error('OAuth cancellation not handled');

          await page.goto(target.url + '/auth/callback', { waitUntil: 'domcontentloaded' });
          const missingCode = await page.locator('[role=alert]').first().textContent();
          if (!missingCode?.includes('Thiếu mã xác thực Google')) throw new Error('Missing OAuth code not handled');
          result.status = 'PASS';
          result.checked = ['login Google button', 'registration Google button', 'staff separation',
            'cancel callback', 'missing-code callback'];
        } catch (error) {
          result.error = error.message;
          result.pageTitle = await page.title().catch(() => '');
          result.bodyExcerpt = (await page.locator('body').innerText().catch(() => '')).slice(0, 450);
          result.browserErrors = browserErrors.slice(0, 5);
          await page.screenshot({ path: path.join(evidenceDirectory, target.name + '-' + device.name + '-failure.png'), fullPage: true }).catch(() => undefined);
        } finally {
          outcomes.push(result);
          await context.close();
          console.log(JSON.stringify(result));
        }
      }
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.join(evidenceDirectory, 'browser-smoke.json'), JSON.stringify({
    ranAt: new Date().toISOString(),
    mode: 'Chrome headless UI smoke. Mobile viewports are emulated.',
    googleOAuth: 'NOT_EXECUTED',
    outcomes,
  }, null, 2) + '\n');
  if (outcomes.some((result) => result.status !== 'PASS')) process.exitCode = 1;
}

main().catch((error) => {
  console.error('BROWSER_SETUP_ERROR', error.message);
  process.exitCode = 1;
});
