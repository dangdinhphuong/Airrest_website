// Passenger-level image upload simulation for the AIRREST boarding pass scanner.
// Run with the Vite web app available at http://127.0.0.1:5174:
//   node tests/boarding-pass-dataset.qa.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const fixtures = path.join(root, 'AIRREST_Boarding_Pass_Test_Images');
const reportPath = path.join(root, 'reports', 'boarding_pass_scan_after_2026-12-09.json');
const url = process.env.APP_URL || 'http://127.0.0.1:5174';

function readExpected() {
  const lines = fs.readFileSync(path.join(fixtures, 'expected_results.csv'), 'utf8')
    .replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const columns = lines.shift().split(',');
  return lines.filter(Boolean).map((line) => {
    const values = line.match(/(?:"(?:[^"]|"")*"|[^,]*)(?:,|$)/g)
      .map((entry) => entry.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
    return Object.fromEntries(columns.map((column, index) => [column, values[index] || '']));
  });
}

async function runCase(browser, expected) {
  const context = await browser.newContext({ permissions: [] });
  const page = await context.newPage();
  const seen = { ocr: false, ai: false, flightLookups: [], networkErrors: [], pageErrors: [] };
  page.on('request', (request) => {
    if (request.url().includes('/ocr/')) seen.ocr = true;
    if (request.url().includes('/api/v1/chat/ticket')) seen.ai = true;
    if (/\/api\/v1\/flights\//.test(request.url())) seen.flightLookups.push(request.url());
  });
  page.on('requestfailed', (request) => {
    if (request.url().includes('/ocr/') || request.url().includes('/api/v1/chat/ticket')) {
      seen.networkErrors.push(`${request.method()} ${new URL(request.url()).pathname}: ${request.failure()?.errorText}`);
    }
  });
  page.on('pageerror', (error) => seen.pageErrors.push(error.message));

  const started = Date.now();
  const result = {
    file: expected.filename,
    type: expected.type,
    expectedFlight: expected.flight,
    expectedDate: expected.fixture_date,
    expectedBehavior: expected.expected_behavior,
  };
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    const homeForm = page.locator('section#top form');
    const homeFlight = homeForm.getByRole('textbox', { name: 'Số hiệu chuyến bay', exact: true });
    const homeDate = homeForm.locator('input[type="date"]');
    const beforeFlight = await homeFlight.inputValue();
    const beforeDate = await homeDate.inputValue();
    await page.getByRole('button', { name: 'Quét mã thẻ lên tàu' }).click();
    const dialog = page.getByRole('dialog', { name: 'Quét mã thẻ lên tàu' });
    await dialog.waitFor({ state: 'visible', timeout: 10_000 });
    await dialog.locator('input[type="file"]').setInputFiles(path.join(fixtures, expected.filename));
    // Finish on barcode success, review gate, or OCR/AI failure.
    await page.waitForFunction(() => {
      const dialog = document.querySelector('[role="dialog"][aria-label="Quét mã thẻ lên tàu"]');
      return !dialog || dialog.querySelector('[data-testid="scan-review"]') || dialog.textContent.includes('Chưa tìm thấy chuyến bay');
    }, undefined, { timeout: 90_000 });
    result.accepted = await dialog.count() === 0;
    result.reviewRequired = await dialog.locator('[data-testid="scan-review"]').count() > 0;
    result.actualFlight = await homeFlight.inputValue();
    result.actualDate = await homeDate.inputValue();
    result.fallback = seen.ai ? 'AI attempted' : seen.ocr ? 'OCR attempted' : 'barcode only';
    if (result.reviewRequired) {
      const review = dialog.locator('[data-testid="scan-review"]');
      result.reviewSource = await review.getAttribute('data-scan-source');
      result.reviewFlight = await review.getByLabel(/Số hiệu chuyến bay/).inputValue();
      result.reviewDate = await review.getByLabel(/Ngày bay/).inputValue();
      if (/^(01|07|08|09)_/.test(expected.filename)) {
        const screenshotDir = path.join(root, 'docs', 'boarding-pass-scanner', 'screenshots');
        fs.mkdirSync(screenshotDir, { recursive: true });
        await page.screenshot({ path: path.join(screenshotDir, `${expected.filename.replace(/\.[^.]+$/, '')}-review.png`) });
      }
      const unchanged = result.actualFlight === beforeFlight && result.actualDate === beforeDate;
      result.preConfirmationLookupCount = seen.flightLookups.length;
      result.unsafeAutoLookup = result.preConfirmationLookupCount > 0;
      result.pass = Boolean(expected.flight) && unchanged && !result.unsafeAutoLookup;
      if (!result.pass) result.verdict = 'UNSAFE_AUTO_ACCEPTANCE';
      else if (result.reviewFlight === expected.flight && result.reviewDate === expected.fixture_date) {
        result.verdict = result.reviewSource === 'barcode' ? 'BARCODE_REVIEW_EXACT' : 'OCR_REVIEW_EXACT';
      } else result.verdict = 'SAFE_CONFIRM_REQUIRED';
      if (result.pass && process.env.VERIFY_CONFIRMATION === '1') {
        await review.getByLabel(/Số hiệu chuyến bay/).fill(expected.flight);
        await review.getByLabel(/Ngày bay/).fill(expected.fixture_date);
        await review.getByTestId('scan-confirm').click();
        await dialog.waitFor({ state: 'hidden', timeout: 10_000 });
        result.confirmedFlight = await homeFlight.inputValue();
        result.confirmedDate = await homeDate.inputValue();
        result.confirmationPass = result.confirmedFlight === expected.flight && result.confirmedDate === expected.fixture_date;
        if (!result.confirmationPass) {
          result.pass = false;
          result.verdict = 'CONFIRMATION_FAILED';
        }
      }
    } else if (result.accepted) {
      const info = await page.locator('#flight-status').innerText().catch(() => '');
      result.ocrConfirmed = info.includes('Thông tin đọc từ chữ in trên ảnh');
      result.aiConfirmed = info.includes('AI đọc từ chữ in trên ảnh');
      result.pass = result.actualFlight === result.expectedFlight && result.actualDate === result.expectedDate;
      result.verdict = result.pass ? 'PASS' : 'WRONG_FLIGHT_OR_DATE';
    } else {
      result.message = (await dialog.innerText()).split('\n').filter((line) =>
        line.includes('Không đọc') || line.includes('Không xử lý') || line.includes('thử ảnh') || line.includes('Chưa tìm')
      ).join(' | ').slice(0, 500);
      const unchanged = result.actualFlight === beforeFlight && result.actualDate === beforeDate;
      if (!expected.flight) {
        result.pass = unchanged;
        result.verdict = unchanged ? 'REJECTED_AS_EXPECTED' : 'NEGATIVE_FALSE_POSITIVE';
      } else {
        result.pass = false;
        result.verdict = 'SCAN_FAILED';
      }
    }
    // Fixture 08 deliberately has invalid barcode bytes but valid printed flight fields.
    if (expected.filename === '08_qr_invalid_payload.png' && result.pass && result.accepted) {
      result.verdict = 'OCR_FALLBACK_CORRECT';
    }
  } catch (error) {
    result.pass = false;
    result.verdict = 'TEST_ERROR';
    result.error = String(error.message || error).slice(0, 800);
    result.actualFlight = await page.locator('section#top form').getByRole('textbox', { name: 'Số hiệu chuyến bay', exact: true }).inputValue().catch(() => null);
    result.actualDate = await page.locator('section#top form input[type="date"]').inputValue().catch(() => null);
  } finally {
    result.elapsedMs = Date.now() - started;
    result.ocrRequested = seen.ocr;
    result.aiRequested = seen.ai;
    result.flightLookupCount = seen.flightLookups.length;
    result.networkErrors = seen.networkErrors;
    result.pageErrors = seen.pageErrors;
    await context.close();
  }
  const candidateFlight = result.reviewRequired ? result.reviewFlight : result.actualFlight;
  const candidateDate = result.reviewRequired ? result.reviewDate : result.actualDate;
  console.log(JSON.stringify({ file: result.file, verdict: result.verdict,
    expected: `${result.expectedFlight}/${result.expectedDate}`,
    candidate: `${candidateFlight || ''}/${candidateDate || ''}`,
    homeBeforeConfirmation: `${result.actualFlight || ''}/${result.actualDate || ''}`,
    confirmed: result.confirmedFlight ? `${result.confirmedFlight}/${result.confirmedDate}` : null,
    fallback: result.fallback, elapsedMs: result.elapsedMs, message: result.message, error: result.error }));
  return result;
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const results = [];
  try {
    for (const expected of readExpected()) results.push(await runCase(browser, expected));
  } finally { await browser.close(); }
  const report = { url, date: new Date().toISOString(), total: results.length,
    passed: results.filter((r) => r.pass).length, results };
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
  console.log(`REPORT ${reportPath}`);
  if (report.passed !== report.total) process.exitCode = 1;
})().catch((error) => { console.error(error); process.exitCode = 1; });
