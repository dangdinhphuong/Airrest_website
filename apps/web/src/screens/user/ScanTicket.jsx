import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImageUp, X } from 'lucide-react';
import { parseBcbp } from '../../lib/bcbp';
import { ocrImage, terminateOcr } from '../../lib/ocr';
import { assessTicketText, redactTicketText } from '../../lib/ticketText';
import { extractTicket, extractTicketFromImage } from '../../data/user';
import { RequiredMark } from '../../components/ui';

// Bộ giải mã (~1,4 MB wasm) chỉ tải khi người dùng mở cửa sổ quét; wasm phục vụ cùng origin, không qua CDN.
let readerPromise;
const loadReader = () => (readerPromise ??= (async () => {
  const [{ readBarcodes, prepareZXingModule }, wasm] = await Promise.all([import('zxing-wasm/reader'), import('zxing-wasm/reader/zxing_reader.wasm?url')]);
  prepareZXingModule({ overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasm.default : prefix + path) }, fireImmediately: true });
  return readBarcodes;
})().catch((e) => { readerPromise = undefined; throw e; }));

const OPTS = { formats: ['PDF417', 'QRCode', 'Aztec', 'DataMatrix'], tryHarder: true, maxNumberOfSymbols: 4 };
// Ảnh chụp/ảnh tải về thường có mã rất nhỏ (mỗi ô chưa tới 1 px) nên đọc nguyên bản thất bại: phóng to, kéo giãn tương phản,
// rồi thử thêm bản đen trắng. Dừng ở lần đầu cho ra thẻ lên tàu hợp lệ.
const firstBcbp = (hits) => hits.filter((h) => h.isValid).map((h) => h.text).find((t) => parseBcbp(t));
async function decodeFile(file, readBarcodes) {
  const direct = firstBcbp(await readBarcodes(file, OPTS));
  if (direct) return direct;
  const bmp = await createImageBitmap(file);
  try {
    const long = Math.max(bmp.width, bmp.height);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    for (const [scale, bw] of [[3, false], [4, false], [2, false], [5, false], [3, true], [4, true]]) {
      const k = Math.min(scale, 4000 / long);
      if (k < 1.5) continue; // ảnh đã đủ lớn, phóng thêm không giúp ích
      canvas.width = Math.round(bmp.width * k); canvas.height = Math.round(bmp.height * k);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const px = img.data; let lo = 255; let hi = 0;
      for (let i = 0; i < px.length; i += 4) { const g = (px[i] * 77 + px[i + 1] * 151 + px[i + 2] * 28) >> 8; px[i] = g; if (g < lo) lo = g; if (g > hi) hi = g; }
      const span = Math.max(1, hi - lo);
      for (let i = 0; i < px.length; i += 4) {
        const g = ((px[i] - lo) * 255) / span;
        px[i] = px[i + 1] = px[i + 2] = bw ? (g > 128 ? 255 : 0) : g;
      }
      const t = firstBcbp(await readBarcodes(img, OPTS));
      if (t) return t;
    }
  } finally { bmp.close?.(); }
  return null;
}

// Thu nhỏ ảnh (cạnh dài <= 1280 px, JPEG) trước khi gửi: AI chạy bằng CPU nên ảnh lớn rất chậm, và đỡ tốn băng thông.
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  try {
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85))) ?? file;
  } finally { bmp.close?.(); }
}

const NOT_FOUND = 'Không đọc được mã vạch hay chữ số hiệu và ngày bay trong ảnh này. Hãy thử ảnh rõ và lớn hơn, hoặc nhập số hiệu chuyến bay thủ công.';
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_SIZE = 15 * 1024 * 1024;

function validFlightDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function normalizedLookup(flight) {
  // Giữ nguyên mã hiển thị. Giá trị lookup có thể khác theo nguồn dữ liệu chuyến bay.
  const match = flight.match(/^([A-Z0-9]{2}|[A-Z]{3})(0+)(\d{1,4}[A-Z]?)$/);
  return match ? `${match[1]}${match[3]}` : flight;
}

// Cửa sổ quét thẻ lên tàu: camera hoặc ảnh. onResult({ flight, date }) chỉ nhận số hiệu và ngày bay.
export default function ScanTicket({ onResult, onClose }) {
  const video = useRef(null);
  const stream = useRef(null);
  const [state, setState] = useState('starting'); // starting | scanning | busy | review | nocam
  const [msg, setMsg] = useState('');
  const [denied, setDenied] = useState(false); // chỉ trong app APK: chưa cấp quyền camera -> popup dẫn tới cài đặt
  const [busyMsg, setBusyMsg] = useState('Đang đọc ảnh…');
  const [shot, setShot] = useState(null); // ảnh vừa chụp/tải lên: giữ trên màn hình (chỉ trong bộ nhớ trình duyệt, không gửi đi) và xử lý trên đúng ảnh này
  const [review, setReview] = useState(null);
  const [reviewError, setReviewError] = useState('');
  const runId = useRef(0); // đổi số này khi Quét lại: kết quả của lần xử lý cũ bị bỏ
  const frozen = useRef(false); // true khi đang giữ ảnh: tạm dừng quét video để không tranh kết quả với ảnh đã chụp

  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  const done = (text) => {
    const p = parseBcbp(text);
    if (!p) return false;
    // Ngày Julian của BCBP không chứa năm. Cần xác nhận năm được suy ra và
    // chọn đúng chặng bay trước khi kích hoạt tra cứu.
    if (p.dateYearInferred || p.legs?.length > 1) {
      frozen.current = true;
      requireConfirmation(p, 'barcode');
      return true;
    }
    stop(); onResult(p); return true;
  };

  const requireConfirmation = (parsed, source) => {
    const legs = Array.isArray(parsed.legs) ? parsed.legs : [];
    setReview({
      flight: String(parsed.flight || parsed.displayFlightNumber || '').toUpperCase(),
      date: String(parsed.date || ''),
      from: String(parsed.from || '').toUpperCase(),
      to: String(parsed.to || '').toUpperCase(),
      time: String(parsed.time || ''),
      rawFlightNumber: parsed.rawFlightNumber || parsed.flight || '',
      dateYearInferred: Boolean(parsed.dateYearInferred),
      legs,
      legIndex: 0,
      source,
    });
    setReviewError('');
    setState('review');
  };

  const confirmReview = () => {
    if (!review) return;
    const flight = review.flight.trim().toUpperCase().replace(/\s+/g, '');
    const date = review.date.trim();
    const from = review.from.trim().toUpperCase();
    const to = review.to.trim().toUpperCase();
    const time = review.time.trim();
    if (!/^(?:[A-Z0-9]{2}|[A-Z]{3})\d{1,4}[A-Z]?$/.test(flight)) {
      setReviewError('Kiểm tra lại số hiệu chuyến bay trên thẻ, ví dụ VN0218.');
      return;
    }
    if (!validFlightDate(date)) {
      setReviewError('Ngày bay chưa hợp lệ. Vui lòng đối chiếu với thẻ lên tàu.');
      return;
    }
    if ((from && !/^[A-Z]{3}$/.test(from)) || (to && !/^[A-Z]{3}$/.test(to)) || (from && to && from === to)) {
      setReviewError('Mã sân bay cần có 3 chữ cái, và điểm đi phải khác điểm đến.');
      return;
    }
    if (time && (!/^\d{2}:\d{2}$/.test(time) || Number(time.slice(0, 2)) > 23 || Number(time.slice(3)) > 59)) {
      setReviewError('Giờ khởi hành cần đúng định dạng HH:MM.');
      return;
    }
    stop();
    onResult({
      flight, date, source: review.source,
      rawFlightNumber: review.rawFlightNumber,
      displayFlightNumber: flight,
      lookupFlightNumber: normalizedLookup(flight),
      extractionSource: review.source.toUpperCase(),
      validationStatus: 'USER_CONFIRMED',
      ...(from && { from }), ...(to && { to }), ...(time && { time }),
    });
  };

  useEffect(() => {
    let alive = true;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-camera');
        const [readBarcodes, s] = await Promise.all([loadReader(), navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })]);
        if (!alive) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s; video.current.srcObject = s; await video.current.play();
        if (!alive) { stop(); return; }
        // Người dùng có thể tải ảnh trong khi lời hứa cấp quyền camera còn pending.
        // Không để kết quả camera trả về muộn ghi đè màn hình đọc ảnh/xác nhận.
        if (!frozen.current) setState('scanning');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        let seen = '';
        while (alive && stream.current) {
          const v = video.current;
          if (v && v.videoWidth && !frozen.current) {
            const k = Math.min(1, 1280 / v.videoWidth);
            canvas.width = Math.round(v.videoWidth * k); canvas.height = Math.round(v.videoHeight * k);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const hits = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), OPTS);
            const text = firstBcbp(hits);
            if (alive && !frozen.current && text && done(text)) return;
            const other = hits.find((h) => h.isValid);
            if (other && other.text !== seen) {
              seen = other.text;
              if (alive) setMsg('Mã này không phải thẻ lên tàu. Hãy hướng camera vào mã trên thẻ lên tàu.');
            }
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch (e) {
        stop();
        if (!alive || frozen.current) return;
        setState('nocam');
        if (e?.name === 'NotAllowedError' && window.Capacitor?.isNativePlatform?.()) setDenied(true);
        setMsg(e?.name === 'NotAllowedError' ? 'Bạn chưa cho phép dùng camera. Hãy cấp quyền hoặc tải ảnh thẻ lên tàu.' : 'Không mở được camera trên thiết bị này. Hãy tải ảnh thẻ lên tàu.');
      }
    })();
    return () => { alive = false; runId.current += 1; frozen.current = true; window.removeEventListener('keydown', onKey); stop(); terminateOcr(); setShot((u) => { if (u) URL.revokeObjectURL(u); return null; }); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Ảnh tải lên hoặc ảnh vừa chụp: mã vạch -> OCR + bộ regex -> nhờ AI đọc giúp (chỉ gửi chữ đã bỏ tên/mã đặt chỗ, không gửi ảnh).
  const processImage = async (file) => {
    frozen.current = true; const my = ++runId.current; const stale = () => my !== runId.current;
    setShot((u) => { if (u) URL.revokeObjectURL(u); return URL.createObjectURL(file); });
    setReview(null); setReviewError(''); setState('busy'); setMsg(''); setBusyMsg('Đang đọc mã vạch…');
    try {
      const readBarcodes = await loadReader();
      const text = await decodeFile(file, readBarcodes);
      if (stale()) return;
      if (text && done(text)) return;
      setBusyMsg('Đang gửi ảnh cho AI của hệ thống đọc (có thể mất vài chục giây)…');
      const seen = await extractTicketFromImage(await shrink(file));
      if (stale()) return;
      if (seen) { stop(); onResult({ ...seen, source: 'ai' }); return; }
      setBusyMsg('AI chưa đọc được, đang đọc chữ in trên ảnh ngay trên máy (vài giây)…');
      const ocrText = await ocrImage(file);
      if (stale()) return;
      const parsed = assessTicketText(ocrText);
      if (parsed) { requireConfirmation(parsed, 'ocr'); return; }
      setBusyMsg('Đang nhờ AI đọc giúp chữ trên ảnh…');
      const safeText = redactTicketText(ocrText);
      const ai = safeText ? await extractTicket(safeText) : null;
      if (stale()) return;
      if (ai?.flight && ai?.date) { requireConfirmation(ai, 'ai'); return; }
      setMsg(NOT_FOUND);
    } catch { if (stale()) return; setMsg('Không xử lý được ảnh này. Hãy thử ảnh khác.'); }
    if (stale()) return;
    setState(stream.current ? 'scanning' : 'nocam');
  };

  // Bỏ ảnh đang giữ để chụp lại (quay về xem camera trực tiếp nếu còn).
  const retake = () => { runId.current += 1; frozen.current = false; setReview(null); setReviewError(''); setState(stream.current ? 'scanning' : 'nocam'); setShot((u) => { if (u) URL.revokeObjectURL(u); return null; }); setMsg(''); };

  const fromFile = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (!IMAGE_TYPES.has(file.type)) { setMsg('Vui lòng chọn tệp ảnh JPG, PNG hoặc WebP.'); return; }
    if (file.size === 0 || file.size > MAX_IMAGE_SIZE) { setMsg('Ảnh phải có dữ liệu và dung lượng không quá 15 MB.'); return; }
    await processImage(file);
  };

  // Chụp một khung hình đang xem trên camera rồi xử lý như ảnh tải lên.
  const capture = async () => {
    const v = video.current;
    if (!v?.videoWidth) { setMsg('Camera chưa sẵn sàng, hãy thử lại sau giây lát.'); return; }
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) { setMsg('Không chụp được ảnh, hãy thử lại.'); return; }
    await processImage(new File([blob], 'ticket.jpg', { type: 'image/jpeg' }));
  };

  return (
    <div className="tw:fixed tw:inset-0 tw:z-[70] tw:grid tw:place-items-end tw:bg-slate-900/70 tw:p-0 tw:sm:place-items-center tw:sm:p-4" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label="Quét mã thẻ lên tàu" onClick={(e) => e.stopPropagation()} className="tw:max-h-[92dvh] tw:w-full tw:max-w-md tw:overflow-y-auto tw:rounded-t-3xl tw:bg-white tw:sm:rounded-3xl tw:shadow-2xl">
        <header className="tw:flex tw:items-center tw:justify-between tw:border-b tw:border-slate-200 tw:px-5 tw:py-4">
          <h2 className="tw:text-base tw:font-extrabold tw:text-[#062253]">Quét mã thẻ lên tàu</h2>
          <button type="button" onClick={onClose} aria-label="Đóng" className="tw:grid tw:size-9 tw:place-items-center tw:rounded-full tw:bg-slate-100 tw:text-slate-600 tw:hover:bg-slate-200"><X size={16} /></button>
        </header>
        <div className="tw:p-5">
          {(state !== 'nocam' || shot) && (
            <div className="tw:relative tw:aspect-[4/3] tw:overflow-hidden tw:rounded-2xl tw:bg-slate-900">
              <video ref={video} muted playsInline className={`tw:size-full tw:object-cover ${shot ? 'tw:hidden' : ''}`} />
              {shot && <img src={shot} alt="Ảnh thẻ lên tàu vừa chụp" data-testid="scan-shot" className="tw:size-full tw:object-contain" />}
              <div className="tw:pointer-events-none tw:absolute tw:inset-6 tw:rounded-xl tw:border-2 tw:border-white/80" />
              {state === 'starting' && <p className="tw:absolute tw:inset-0 tw:grid tw:place-items-center tw:text-sm tw:font-semibold tw:text-white">Đang mở camera…</p>}
              {state === 'busy' && <p className="tw:absolute tw:inset-0 tw:grid tw:place-content-center tw:gap-1 tw:bg-slate-900/60 tw:px-6 tw:text-center tw:text-sm tw:font-semibold tw:text-white"><span className="tw:text-base tw:font-extrabold">Đang tìm chuyến bay…</span><span className="tw:text-xs tw:font-medium tw:text-white/80">{busyMsg}</span></p>}
            </div>
          )}
          {shot && (
            <div className="tw:mt-3 tw:flex tw:items-center tw:justify-between tw:gap-3">
              <span className="tw:text-sm tw:font-semibold tw:text-slate-700">{state === 'busy' ? 'Đang tìm chuyến bay…' : state === 'review' ? 'Vui lòng kiểm tra thông tin' : 'Chưa tìm thấy chuyến bay'}</span>
              <button type="button" onClick={retake} data-testid="scan-retake" className="tw:flex tw:min-h-11 tw:items-center tw:gap-2 tw:rounded-xl tw:border tw:border-blue-300 tw:px-4 tw:text-sm tw:font-bold tw:text-blue-700 tw:hover:bg-blue-50"><Camera size={17} /> Quét lại</button>
            </div>
          )}
          {state === 'review' && review && (
            <div data-testid="scan-review" data-scan-source={review.source} className="tw:mt-4 tw:rounded-2xl tw:border tw:border-amber-200 tw:bg-amber-50 tw:p-4">
              <h3 className="tw:text-sm tw:font-extrabold tw:text-amber-950">Xác nhận thông tin trên thẻ</h3>
              <p className="tw:mt-1 tw:text-xs tw:leading-5 tw:text-amber-900">Chữ in trên ảnh có thể bị đọc sai, đặc biệt là số hiệu chuyến bay. Hãy đối chiếu từng trường với ảnh phía trên và sửa nếu cần. AIRREST chỉ tra cứu sau khi bạn xác nhận.</p>
              {review.dateYearInferred && <p className="tw:mt-2 tw:text-xs tw:font-semibold tw:text-amber-950">Thẻ mã vạch chỉ ghi ngày trong năm. Vui lòng kiểm tra kỹ năm của ngày bay được gợi ý.</p>}
              {review.legs.length > 1 && (
                <label className="tw:mt-3 tw:grid tw:gap-1 tw:text-xs tw:font-semibold tw:text-slate-800">
                  <span>Chọn chặng bay cần tra cứu</span>
                  <select data-testid="scan-leg" value={review.legIndex} onChange={(e) => {
                    const legIndex = Number(e.target.value);
                    const leg = review.legs[legIndex];
                    setReview((current) => ({ ...current, legIndex, flight: leg.flight, date: leg.date, from: leg.from, to: leg.to, rawFlightNumber: leg.rawFlightNumber, dateYearInferred: Boolean(leg.dateYearInferred) }));
                    setReviewError('');
                  }} className="tw:min-h-11 tw:w-full tw:rounded-lg tw:border tw:border-amber-300 tw:bg-white tw:px-3 tw:text-sm">
                    {review.legs.map((leg, index) => <option value={index} key={index}>{`Chặng ${index + 1}: ${leg.from} → ${leg.to} · ${leg.flight}`}</option>)}
                  </select>
                </label>
              )}
              <div className="tw:mt-3 tw:grid tw:gap-3 tw:sm:grid-cols-2">
                {[
                  ['flight', 'Số hiệu chuyến bay', 'text', true],
                  ['date', 'Ngày bay', 'date', true],
                  ['from', 'Sân bay đi', 'text', false],
                  ['to', 'Sân bay đến', 'text', false],
                  ['time', 'Giờ khởi hành', 'time', false],
                ].map(([field, label, type, required]) => (
                  <label key={field} className="tw:grid tw:gap-1 tw:text-xs tw:font-semibold tw:text-slate-800">
                    <span>{label}{required && <><RequiredMark /><span className="tw:ml-1 tw:text-amber-700">· Kiểm tra</span></>}</span>
                    <input type={type} value={review[field]} required={required} onChange={(e) => { setReview((current) => ({ ...current, [field]: e.target.value })); setReviewError(''); }}
                      autoComplete="off" className="tw:min-h-11 tw:w-full tw:rounded-lg tw:border tw:border-amber-300 tw:bg-white tw:px-3 tw:text-sm tw:font-semibold tw:text-slate-900" />
                  </label>
                ))}
              </div>
              {reviewError && <p role="alert" className="tw:mt-3 tw:text-xs tw:font-semibold tw:text-red-700">{reviewError}</p>}
              <button type="button" onClick={confirmReview} data-testid="scan-confirm" className="tw:mt-4 tw:min-h-11 tw:w-full tw:rounded-xl tw:bg-blue-700 tw:px-4 tw:text-sm tw:font-bold tw:text-white">Xác nhận và tra cứu chuyến bay</button>
            </div>
          )}
          {state === 'scanning' && !shot && <button type="button" onClick={capture} data-testid="scan-capture" className="tw:mt-3 tw:flex tw:min-h-11 tw:w-full tw:items-center tw:justify-center tw:gap-2 tw:rounded-xl tw:bg-blue-600 tw:px-4 tw:text-sm tw:font-bold tw:text-white tw:hover:bg-blue-700"><Camera size={17} /> Chụp và đọc thẻ</button>}
          <p className="tw:mt-3 tw:text-xs tw:leading-5 tw:text-slate-500">
            {state === 'nocam' ? <Camera size={14} className="tw:mr-1 tw:inline" /> : null}
            {msg || 'Đưa mã vạch/QR trên thẻ lên tàu vào khung, hoặc bấm Chụp để đọc chữ in trên thẻ. Chỉ số hiệu chuyến bay, ngày bay, sân bay và giờ được dùng. Nếu không đọc được mã vạch, ảnh được gửi tới AI chạy trong hệ thống AIRREST để đọc; ảnh chỉ nằm trong bộ nhớ lúc xử lý và bị xóa ngay sau đó, không lưu. Hệ thống chỉ lấy số hiệu, ngày bay, sân bay và giờ, không lấy tên hay mã đặt chỗ.'}
          </p>
          {msg && state !== 'nocam' && <p role="alert" className="tw:sr-only">{msg}</p>}
          <label className="tw:mt-4 tw:flex tw:min-h-11 tw:cursor-pointer tw:items-center tw:justify-center tw:gap-2 tw:rounded-xl tw:border tw:border-slate-300 tw:px-4 tw:text-sm tw:font-bold tw:text-slate-700 tw:hover:bg-slate-50">
            <ImageUp size={17} /> Tải ảnh thẻ lên tàu
            <input type="file" accept="image/jpeg,image/png,image/webp" className="tw:sr-only" onChange={fromFile} />
          </label>
          {state !== 'review' && <button type="button" onClick={onClose} className="tw:mt-2 tw:min-h-11 tw:w-full tw:rounded-xl tw:text-xs tw:font-semibold tw:text-slate-500 tw:hover:bg-slate-50">Nhập số hiệu chuyến bay thủ công</button>}
        </div>
      </section>
      {denied && (
        <div role="alertdialog" aria-modal="true" aria-label="Cần quyền camera" onClick={(e) => e.stopPropagation()} className="tw:fixed tw:inset-0 tw:z-[80] tw:grid tw:place-items-center tw:bg-slate-900/60 tw:p-6">
          <div className="tw:w-full tw:max-w-xs tw:rounded-2xl tw:bg-white tw:p-5 tw:text-center tw:shadow-2xl">
            <Camera size={28} className="tw:mx-auto tw:text-blue-600" />
            <h3 className="tw:mt-2 tw:text-base tw:font-extrabold tw:text-[#062253]">Cần quyền dùng camera</h3>
            <p className="tw:mt-2 tw:text-sm tw:leading-5 tw:text-slate-600">Ứng dụng chưa được cấp quyền camera. Mở Cài đặt, chọn Quyền, bật Camera, rồi quay lại và quét lại.</p>
            <button type="button" onClick={() => window.Capacitor?.Plugins?.AppSettings?.open?.()} className="tw:mt-4 tw:min-h-11 tw:w-full tw:rounded-xl tw:bg-blue-600 tw:px-4 tw:text-sm tw:font-bold tw:text-white tw:hover:bg-blue-700">Mở cài đặt</button>
            <button type="button" onClick={() => setDenied(false)} className="tw:mt-2 tw:min-h-11 tw:w-full tw:rounded-xl tw:text-sm tw:font-bold tw:text-slate-600 tw:hover:bg-slate-50">Để sau</button>
          </div>
        </div>
      )}
    </div>
  );
}
