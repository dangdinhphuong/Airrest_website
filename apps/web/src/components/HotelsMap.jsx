import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Star, X } from 'lucide-react';
import Photo from '../screens/user/Photo';
import { money } from '../lib/time';

// Bản đồ toàn màn hình cho trang Nơi nghỉ: cột bộ lọc | danh sách khách sạn trong khung nhìn | bản đồ (Leaflet + OpenStreetMap).
// Danh sách chỉ hiện khách sạn đang nằm trong khung nhìn; rê chuột lên thẻ thì ghim giá tương ứng nổi lên (và ngược lại).
// Ô bản đồ tải từ tile.openstreetmap.org. Chỉ vẽ khách sạn có tọa độ.
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer noopener">OpenStreetMap</a>';
const short = (v) => `${Math.round(v / 1000)}k`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PIN = { // [nền, chữ, viền, phóng to]
  normal: ['#062253', '#fff', '#fff', 1],
  hover: ['#fff', '#062253', '#2563eb', 1.15],
  sel: ['#2563eb', '#fff', '#fff', 1.15],
};

const pinIcon = (h, st) => {
  const [bg, fg, bd, sc] = PIN[st];
  return L.divIcon({
    className: '', iconSize: [64, 30], iconAnchor: [32, 30],
    html: `<div data-testid="map-pin" data-state="${st}" style="display:grid;place-items:center;min-width:54px;height:28px;padding:0 10px;border-radius:99px;font:700 12px/1 system-ui,sans-serif;box-shadow:0 2px 8px rgba(15,23,42,.3);border:2px solid ${bd};background:${bg};color:${fg};transform:scale(${sc})">${esc(h.room ? short(h.room.price) : '—')}</div>`,
  });
};

export default function HotelsMap({ hotels, filters, fitKey, loading = false, onClose, onOpen }) {
  const box = useRef(null); const map = useRef(null); const markers = useRef(new Map()); const styled = useRef(new Map());
  const fitted = useRef(null); const cards = useRef(new Map());
  const [selectedId, setSelectedId] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const [view, setView] = useState(null); // khung nhìn hiện tại của bản đồ
  const items = useMemo(() => hotels.filter((h) => Number.isFinite(h.lat) && Number.isFinite(h.lng)), [hotels]);
  const visible = useMemo(() => (view ? items.filter((h) => view.contains([h.lat, h.lng])) : items), [items, view]);
  const cb = useRef({ onOpen }); cb.current = { onOpen };

  useEffect(() => { // khóa cuộn trang nền, Esc để đóng
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  useEffect(() => {
    const m = L.map(box.current, { zoomControl: true, scrollWheelZoom: true }).setView([16, 106], 5);
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m);
    m.on('moveend', () => setView(m.getBounds()));
    map.current = m; setView(m.getBounds());
    const ro = new ResizeObserver(() => { m.invalidateSize(); setView(m.getBounds()); });
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  const idsKey = items.map((h) => h.id).join(',');
  useEffect(() => { // vẽ lại ghim khi tập kết quả đổi; căn khung nhìn khi bộ lọc đổi (không căn lại khi chỉ nạp thêm trang)
    const m = map.current; if (!m) return;
    markers.current.forEach((mk) => mk.remove()); markers.current.clear(); styled.current.clear();
    items.forEach((h) => {
      const mk = L.marker([h.lat, h.lng], { icon: pinIcon(h, 'normal'), title: h.name, riseOnHover: true }).addTo(m);
      mk.on('click', () => setSelectedId(h.id));
      mk.on('mouseover', () => setHoverId(h.id));
      mk.on('mouseout', () => setHoverId((cur) => (cur === h.id ? null : cur)));
      markers.current.set(h.id, mk); styled.current.set(h.id, 'normal');
    });
    if (items.length && fitted.current !== fitKey) {
      fitted.current = fitKey;
      m.fitBounds(L.latLngBounds(items.map((h) => [h.lat, h.lng])), { padding: [50, 50], maxZoom: 15, animate: false });
      setView(m.getBounds());
    }
  }, [idsKey, fitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { // kiểu ghim: chọn > rê chuột > thường; chỉ đổi biểu tượng của ghim thay đổi
    items.forEach((h) => {
      const mk = markers.current.get(h.id); if (!mk) return;
      const st = h.id === selectedId ? 'sel' : h.id === hoverId ? 'hover' : 'normal';
      if (styled.current.get(h.id) === st) return;
      styled.current.set(h.id, st); mk.setIcon(pinIcon(h, st)).setZIndexOffset(st === 'normal' ? 0 : 1000);
    });
  }, [selectedId, hoverId, idsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { // ghim đang chọn: thẻ nổi + cuộn thẻ trong danh sách vào tầm nhìn
    const m = map.current; const h = items.find((x) => x.id === selectedId);
    if (!m || !h) return undefined;
    cards.current.get(h.id)?.scrollIntoView({ block: 'nearest' });
    const el = document.createElement('div'); el.style.cssText = 'display:grid;gap:4px;width:190px;font-family:system-ui,sans-serif';
    const name = document.createElement('strong'); name.textContent = h.name; name.style.fontSize = '14px';
    const price = document.createElement('span'); price.textContent = h.room ? `${money(h.room.price)} / đêm${h.rating ? ` · ★ ${h.rating}` : ''}` : ''; price.style.cssText = 'font-size:12px;color:#475569';
    const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = 'Xem chi tiết khách sạn'; btn.style.cssText = 'margin-top:4px;min-height:36px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:700;cursor:pointer';
    btn.addEventListener('click', () => cb.current.onOpen(h.id));
    el.append(name, price, btn);
    const pop = L.popup({ offset: [0, -30], closeButton: true, autoPan: false }).setLatLng([h.lat, h.lng]).setContent(el).openOn(m);
    return () => { pop.close(); };
  }, [selectedId, idsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div role="dialog" aria-modal="true" aria-label="Bản đồ nơi nghỉ" data-testid="hotels-map" className="tw:fixed tw:inset-0 tw:z-[80] tw:flex tw:bg-white">
      <aside aria-label="Bộ lọc" className="tw:hidden tw:w-[250px] tw:shrink-0 tw:overflow-y-auto tw:border-r tw:border-slate-200 tw:p-4 tw:xl:block">
        <h2 className="tw:mb-4 tw:text-base tw:font-bold">Chọn lọc theo:</h2>
        {filters}
      </aside>
      <section aria-label="Danh sách nơi nghỉ trong khu vực bản đồ" className="tw:hidden tw:w-[360px] tw:shrink-0 tw:flex-col tw:border-r tw:border-slate-200 tw:lg:flex">
        <p aria-live="polite" className="tw:border-b tw:border-slate-200 tw:bg-white tw:px-4 tw:py-3 tw:text-sm tw:font-bold">
          {visible.length} nơi nghỉ trong khu vực bản đồ{loading && <span className="tw:ml-2 tw:text-xs tw:font-normal tw:text-slate-500">đang tải thêm…</span>}
        </p>
        <ul className="tw:min-h-0 tw:flex-1 tw:overflow-y-auto">
          {visible.map((h) => (
            <li key={h.id} ref={(el) => { if (el) cards.current.set(h.id, el); else cards.current.delete(h.id); }}>
              <button type="button" data-testid="map-card" aria-pressed={h.id === selectedId}
                onClick={() => { setSelectedId(h.id); map.current?.panTo([h.lat, h.lng]); }}
                onMouseEnter={() => setHoverId(h.id)} onMouseLeave={() => setHoverId((cur) => (cur === h.id ? null : cur))} onFocus={() => setHoverId(h.id)} onBlur={() => setHoverId((cur) => (cur === h.id ? null : cur))}
                className={`tw:flex tw:w-full tw:gap-3 tw:border-b tw:border-slate-100 tw:p-3 tw:text-left ${h.id === selectedId ? 'tw:bg-blue-50' : h.id === hoverId ? 'tw:bg-slate-50' : ''}`}>
                <span className="tw:relative tw:block tw:h-28 tw:w-24 tw:shrink-0 tw:overflow-hidden tw:rounded-lg"><Photo src={h.image} alt={h.name} size={28} /></span>
                <span className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col">
                  <span className="tw:text-sm tw:font-bold tw:text-blue-700">{h.name}</span>
                  <span className="tw:mt-1 tw:flex tw:items-center tw:gap-1 tw:text-xs tw:text-slate-500"><MapPin size={12} aria-hidden="true" />{h.distanceKm} km · {h.travelMinutes} phút đi xe</span>
                  {h.rating && <span className="tw:mt-1 tw:flex tw:items-center tw:gap-1 tw:text-xs tw:text-slate-600"><span className="tw:flex tw:items-center tw:gap-1 tw:rounded-md tw:bg-emerald-50 tw:px-1.5 tw:py-0.5 tw:font-bold tw:text-emerald-700"><Star size={11} fill="currentColor" aria-hidden="true" />{h.rating}</span>{h.ratingCount} đánh giá</span>}
                  <span className="tw:mt-auto tw:flex tw:flex-wrap tw:gap-1 tw:pt-1">{h.freeCancel && <span className="tw:rounded tw:bg-emerald-50 tw:px-1.5 tw:py-0.5 tw:text-[11px] tw:font-semibold tw:text-emerald-700">Hủy miễn phí</span>}{h.hourly && <span className="tw:rounded tw:bg-amber-50 tw:px-1.5 tw:py-0.5 tw:text-[11px] tw:font-semibold tw:text-amber-800">Theo giờ</span>}</span>
                  {h.room && <span className="tw:text-right tw:text-base tw:font-extrabold">{money(h.room.price)}<span className="tw:text-[11px] tw:font-normal tw:text-slate-500"> / đêm</span></span>}
                </span>
              </button>
            </li>
          ))}
          {!visible.length && <li className="tw:p-6 tw:text-center tw:text-sm tw:text-slate-500">{loading ? 'Đang tải…' : 'Không có nơi nghỉ nào trong khu vực này. Hãy kéo hoặc thu nhỏ bản đồ.'}</li>}
        </ul>
      </section>
      <div className="tw:relative tw:min-w-0 tw:flex-1">
        <div ref={box} className="tw:h-full tw:w-full" />
        <button type="button" onClick={onClose} className="tw:absolute tw:right-4 tw:top-4 tw:z-[1000] tw:flex tw:min-h-11 tw:items-center tw:gap-2 tw:rounded-lg tw:bg-white tw:px-4 tw:text-sm tw:font-bold tw:shadow-lg"><X size={16} aria-hidden="true" />Đóng bản đồ</button>
        {!items.length && !loading && <p className="tw:absolute tw:inset-x-0 tw:top-1/2 tw:z-[1000] tw:text-center tw:text-sm tw:font-semibold tw:text-slate-600">Không có nơi nghỉ nào có tọa độ để hiển thị.</p>}
      </div>
    </div>
  );
}
