// OCR chạy hoàn toàn trong trình duyệt (tesseract.js), tệp phục vụ cùng origin ở /ocr (xem scripts/copy-ocr-assets.mjs).
// Chỉ tải khi cần; ảnh không rời khỏi máy người dùng.
let workerPromise;
const base = () => new URL(`${import.meta.env.BASE_URL}ocr`, window.location.origin).href;

const getWorker = () => (workerPromise ??= (async () => {
  const { createWorker } = await import('tesseract.js');
  const w = await createWorker('eng', 1, { workerPath: `${base()}/worker.min.js`, corePath: base(), langPath: base(), gzip: true });
  await w.setParameters({ tessedit_pageseg_mode: '6' }); // một khối văn bản đồng nhất: đọc tốt nhất với thẻ lên tàu nhiều cột
  return w;
})().catch((e) => { workerPromise = undefined; throw e; }));

export async function terminateOcr() {
  const p = workerPromise; workerPromise = undefined;
  try { await (await p)?.terminate(); } catch { /* đã hủy hoặc chưa tạo */ }
}

// Ảnh thẻ thường nhỏ và nền xám: phóng tối đa 3 lần, chuyển xám, kéo giãn tương phản.
// Crop được thực hiện trước khi phóng để không làm giảm độ phân giải vùng chữ.
function prepare(bmp, widthFraction = 1) {
  const width = Math.round(bmp.width * widthFraction);
  const k = Math.min(3, 3000 / Math.max(width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, width, bmp.height, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const px = img.data;
  let lo = 255;
  let hi = 0;
  for (let i = 0; i < px.length; i += 4) {
    const g = (px[i] * 77 + px[i + 1] * 151 + px[i + 2] * 28) >> 8;
    px[i] = g;
    if (g < lo) lo = g;
    if (g > hi) hi = g;
  }
  const span = Math.max(1, hi - lo);
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = ((px[i] - lo) * 255) / span;
  ctx.putImageData(img, 0, 0);
  return c;
}

const flightPattern = /(?<![A-Z0-9])(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\s?\d{3,4}[A-Z]?(?![A-Z0-9])/i;
const flightCandidates = /(?<![A-Z0-9])(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\s?\d{3,4}[A-Z]?(?![A-Z0-9])/gi;
const digitsOnlyPattern = /(?<![A-Z0-9])\d{5,6}(?![A-Z0-9])/g;

export async function ocrImage(file) {
  const [worker, bmp] = await Promise.all([getWorker(), createImageBitmap(file)]);
  try {
    const canvas = prepare(bmp);
    let text;
    try {
      ({ data: { text } } = await worker.recognize(canvas));
    } finally {
      canvas.width = canvas.height = 0;
    }

    // Retry only when a labeled flight field was read as digits without a carrier.
    // A second, smaller image may recover letters lost among neighboring QR graphics.
    // Keep the original OCR result unless both passes agree on the flight digits.
    const flightLabel = text.search(/\bFLIGHT\b/i);
    const ambiguous = flightLabel >= 0 && !flightPattern.test(text)
      ? [...text.slice(flightLabel, flightLabel + 160).matchAll(digitsOnlyPattern)].map((match) => match[0].slice(-4))
      : [];
    if (!ambiguous.length) return text;

    const cropped = prepare(bmp, 0.6);
    try {
      const { data } = await worker.recognize(cropped);
      const candidates = [...data.text.toUpperCase().matchAll(flightCandidates)];
      if (candidates.some((match) => ambiguous.some((digits) => match[0].includes(digits)))) {
        return `${text}\n${data.text}`;
      }
    } finally {
      cropped.width = cropped.height = 0;
    }
    return text;
  } finally {
    bmp.close?.();
  }
}
