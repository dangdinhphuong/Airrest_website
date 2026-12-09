// Simulate a camera permission denial arriving AFTER a passenger uploaded a boarding pass.
// The late result must not dismiss the flight confirmation UI.
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const url = process.env.APP_URL || 'http://127.0.0.1:5174';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const flightRequests = [];
    page.on('request', (request) => {
      if (/\/api\/v1\/flights\//.test(request.url())) flightRequests.push(request.url());
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        configurable: true,
        value: () => new Promise((resolve, reject) => {
          window.__rejectBoardingCamera = reject;
        }),
      });
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    const home = page.locator('section#top form');
    await page.getByRole('button', { name: 'Quét mã thẻ lên tàu' }).click();
    const dialog = page.getByRole('dialog', { name: 'Quét mã thẻ lên tàu' });
    await dialog.locator('input[type="file"]').setInputFiles(path.join(root, 'AIRREST_Boarding_Pass_Test_Images', '01_qr_clean.png'));
    const review = dialog.getByTestId('scan-review');
    await review.waitFor({ state: 'visible', timeout: 30_000 });
    if (await review.getByLabel(/Số hiệu chuyến bay/).inputValue() !== 'ZZ0901') throw new Error('Barcode extraction incorrect');
    if (flightRequests.length) throw new Error('Flight lookup happened before confirmation');

    await page.evaluate(() => window.__rejectBoardingCamera(new DOMException('Permission denied', 'NotAllowedError')));
    await page.waitForTimeout(250);
    if (!(await review.isVisible())) throw new Error('Late camera rejection dismissed the review screen');
    await review.getByTestId('scan-confirm').click();
    await dialog.waitFor({ state: 'hidden', timeout: 10_000 });
    if (await home.getByRole('textbox', { name: 'Số hiệu chuyến bay', exact: true }).inputValue() !== 'ZZ0901') {
      throw new Error('Confirmed flight did not reach Home');
    }
    console.log('PASS camera permission rejection after file upload keeps confirmation and blocks early lookup');
  } finally {
    await context.close();
    await browser.close();
  }
})().catch((error) => {
  console.error('FAIL camera permission race:', error.message);
  process.exitCode = 1;
});
