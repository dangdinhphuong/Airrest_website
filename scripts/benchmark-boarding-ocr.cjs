// Local-only browser benchmark for AIRREST's Tesseract pipeline.
// Start Vite with: cd apps/web && ../../node_modules/.bin/vite --host 127.0.0.1 --port 5174
// Then run: node scripts/benchmark-boarding-ocr.cjs --phase=baseline
//           node scripts/benchmark-boarding-ocr.cjs --phase=explore
//           node scripts/benchmark-boarding-ocr.cjs --phase=after
// The fixture images stay in the local Chromium process. No OCR text or images are uploaded.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const fixtures = path.join(root, 'AIRREST_Boarding_Pass_Test_Images');
const output = path.join(__dirname, 'benchmark-boarding-ocr-results.json');
const phase = process.argv.find((arg) => arg.startsWith('--phase='))?.split('=')[1] || 'baseline';
const names = (process.argv.find((arg) => arg.startsWith('--cases='))?.split('=')[1] || '07,08,09,10').split(',');
const cases = fs.readFileSync(path.join(fixtures, 'expected_results.csv'), 'utf8')
  .split(/\r?\n/).slice(1).filter(Boolean)
  .map((line) => {
    const fields = line.match(/(?:"(?:[^"]|"")*"|[^,]*)(?:,|$)/g)
      .map((part) => part.replace(/,$/, '').replace(/^"|"$/g, ''));
    return { filename: fields[0], flight: fields[3], date: fields[4] };
  }).filter((test) => names.some((prefix) => test.filename.startsWith(prefix)));

const profiles = phase === 'field'
  ? [
    ...['7', '8', '13', '6'].flatMap((psm) => ['stretch', 'raw', 'threshold'].map((pixels) => ({
      name: `field-psm${psm}-${pixels}-whitelist`, psm, region: 'field', pixels, whitelist: true,
    }))),
    ...[1, 1.5, 2, 4].map((scale) => ({ name: `field-psm7-scale${scale}`, psm: '7', region: 'field', pixels: 'stretch', scale, whitelist: true })),
  ]
  : phase === 'explore'
  ? [
    { name: 'full-psm6', psm: '6', region: 'full', pixels: 'stretch' },
    { name: 'full-psm3', psm: '3', region: 'full', pixels: 'stretch' },
    { name: 'full-psm11', psm: '11', region: 'full', pixels: 'stretch' },
    { name: 'full-psm11-raw', psm: '11', region: 'full', pixels: 'raw' },
    { name: 'left-psm6', psm: '6', region: 'left', pixels: 'stretch' },
    { name: 'left-psm11', psm: '11', region: 'left', pixels: 'stretch' },
    { name: 'top-psm11', psm: '11', region: 'top', pixels: 'stretch' },
    { name: 'field-psm7', psm: '7', region: 'field', pixels: 'stretch' },
    { name: 'field-psm8', psm: '8', region: 'field', pixels: 'stretch' },
    { name: 'field-psm13', psm: '13', region: 'field', pixels: 'stretch' },
    { name: 'field-psm7-raw', psm: '7', region: 'field', pixels: 'raw' },
    { name: 'field-psm8-raw', psm: '8', region: 'field', pixels: 'raw' },
  ]
  : [{ name: `app-${phase}`, app: true }];

const onlySafeLines = (text) => text.split(/\r?\n/)
  .filter((line) => /FLIGHT|FLT|CHUY|DATE|NGAY|NGÀY|DEC|\b[A-Z0-9]{2}\d{3,4}\b|\b\d{6}\b/i.test(line))
  .filter((line) => !/PASSENGER|BOOKING|HÀNH KHÁCH|MÃ ĐẶT/i.test(line))
  .map((line) => line.slice(0, 110)).slice(0, 12);

async function main() {
  if (phase === 'baseline' && fs.existsSync(output)
    && JSON.parse(fs.readFileSync(output, 'utf8')).baseline
    && !process.argv.includes('--overwrite-baseline')) {
    throw new Error('The recorded baseline is preserved. Pass --overwrite-baseline only to intentionally replace it.');
  }
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-precise-memory-info'] });
  const page = await browser.newPage();
  const requests = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('http://127.0.0.1:5174/') || url.startsWith('blob:') || url.startsWith('data:')) {
      return route.continue();
    }
    requests.push(url);
    return route.abort();
  });
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:5174/') && !request.url().startsWith('blob:') && !request.url().startsWith('data:')) requests.push(request.url());
  });
  try {
    // Avoid mounting the React app and its HMR reloads during long experiments.
    await page.route('http://127.0.0.1:5174/__ocr_benchmark__', (route) => route.fulfill({
      status: 200, contentType: 'text/html', body: '<!doctype html><title>Local OCR benchmark</title>',
    }));
    await page.goto('http://127.0.0.1:5174/__ocr_benchmark__', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      const input = document.createElement('input');
      input.type = 'file';
      input.id = 'ocr-benchmark-input';
      document.body.append(input);
    });
    const results = [];
    for (const item of cases) {
      await page.locator('#ocr-benchmark-input').setInputFiles(path.join(fixtures, item.filename));
      for (const profile of profiles) {
        const measurements = await page.evaluate(async (profile) => {
          const file = document.querySelector('#ocr-benchmark-input').files[0];
          const start = performance.now();
          let data;
          if (profile.app) {
            const { ocrImage } = await import('/src/lib/ocr.js');
            data = { text: await ocrImage(file), confidence: null };
          } else {
            if (!window.__benchmarkWorker) {
              const { createWorker } = (await import('/@id/tesseract.js')).default;
              const base = new URL('/ocr', location.origin).href;
              window.__benchmarkWorker = await createWorker('eng', 1, {
                workerPath: `${base}/worker.min.js`, corePath: base, langPath: base, gzip: true,
              });
            }
            await window.__benchmarkWorker.setParameters({
              tessedit_pageseg_mode: profile.psm,
              tessedit_char_whitelist: profile.whitelist ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' : '',
            });
            const bmp = await createImageBitmap(file);
            let canvas;
            try {
              const rect = profile.region === 'field'
                // Exploratory synthetic-layout-only crop, never used by production OCR.
                ? [Math.round(bmp.width * 0.025), Math.round(bmp.height * 0.46), Math.round(bmp.width * 0.225), Math.round(bmp.height * 0.065)]
                : profile.region === 'left'
                ? [0, 0, Math.round(bmp.width * 0.6), bmp.height]
                : profile.region === 'top'
                  ? [0, 0, bmp.width, Math.round(bmp.height * 0.65)]
                  : [0, 0, bmp.width, bmp.height];
              const [x, y, width, height] = rect;
              const scale = Math.min(profile.scale ?? 3, 3000 / Math.max(width, height));
              canvas = document.createElement('canvas');
              canvas.width = Math.round(width * scale);
              canvas.height = Math.round(height * scale);
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(bmp, x, y, width, height, 0, 0, canvas.width, canvas.height);
              if (profile.pixels !== 'raw') {
                const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const px = image.data;
                let low = 255;
                let high = 0;
                for (let i = 0; i < px.length; i += 4) {
                  const gray = (px[i] * 77 + px[i + 1] * 151 + px[i + 2] * 28) >> 8;
                  px[i] = gray;
                  low = Math.min(low, gray);
                  high = Math.max(high, gray);
                }
                const span = Math.max(1, high - low);
                for (let i = 0; i < px.length; i += 4) {
                  const value = ((px[i] - low) * 255) / span;
                  px[i] = px[i + 1] = px[i + 2] = profile.pixels === 'threshold' ? (value < 130 ? 0 : 255) : value;
                }
                ctx.putImageData(image, 0, 0);
              }
              const result = await window.__benchmarkWorker.recognize(canvas);
              data = { text: result.data.text, confidence: result.data.confidence };
            } finally { bmp.close?.(); canvas && (canvas.width = canvas.height = 0); }
          }
          const end = performance.now();
          const { assessTicketText } = await import('/src/lib/ticketText.js');
          const assessed = assessTicketText(data.text, new Date('2026-12-09T12:00:00Z'));
          return {
            text: data.text,
            confidence: data.confidence,
            elapsedMs: Math.round(end - start),
            heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
            assessedFlight: assessed?.flight || null,
            assessment: assessed?.validationStatus || null,
          };
        }, profile);
        const upper = measurements.text.toUpperCase();
        const row = {
          filename: item.filename,
          profile: profile.name,
          expectedFlight: item.flight,
          exactFlightPresent: item.flight ? upper.includes(item.flight) : null,
          expectedDate: item.date,
          ocrLines: onlySafeLines(measurements.text),
          confidence: measurements.confidence,
          elapsedMs: measurements.elapsedMs,
          heapMB: measurements.heapMB,
          assessedFlight: measurements.assessedFlight,
          assessment: measurements.assessment,
        };
        results.push(row);
        console.log(JSON.stringify(row));
        const previous = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output, 'utf8')) : {};
        previous[phase] = { ranAt: new Date().toISOString(), browser: browser.version(), results, externalRequests: requests };
        fs.writeFileSync(output, JSON.stringify(previous, null, 2) + '\n');
      }
    }
    await page.evaluate(async () => {
      await window.__benchmarkWorker?.terminate();
      const { terminateOcr } = await import('/src/lib/ocr.js');
      await terminateOcr();
    });
    const previous = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output, 'utf8')) : {};
    previous[phase] = { ranAt: new Date().toISOString(), browser: browser.version(), results, externalRequests: requests };
    fs.writeFileSync(output, JSON.stringify(previous, null, 2) + '\n');
    console.log('RESULT_FILE', output);
  } finally { await browser.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
