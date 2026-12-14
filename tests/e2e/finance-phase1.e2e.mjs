// E2E trình duyệt thật cho AIRREST Finance Phase 1 (ưu đãi sân bay). Chạy: node tests/e2e/finance-phase1.e2e.mjs
// Cần stack local + DB mới (người trong DB chỉ dùng được 1 lần khi đang giữ ưu đãi). Chạy một phần: ONLY=1,2,3 node ...
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const EVID = path.resolve(HERE, '../../evidence/finance-phase1');
const BASE = process.env.WEB_URL || 'http://127.0.0.1:5199';
const PW = 'Demo@2026!';
const PHONE = '0912345678';
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
fs.mkdirSync(EVID, { recursive: true });
if (!ONLY.length || process.env.CLEAN === '1') for (const f of fs.readdirSync(EVID)) if (f.endsWith('.png')) fs.unlinkSync(path.join(EVID, f)); // ảnh cũ

const vnDate = (plus = 0) => new Date(Date.now() + 7 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10);
const TODAY = vnDate(0);

const P = {
  anh: { fullName: 'Nguyễn Minh Anh', citizenId: '079090000001', age: '30', gender: 'MALE' },
  ha: { fullName: 'Lê Thu Hà', citizenId: '079090000002', age: '27', gender: 'FEMALE' },
  bao: { fullName: 'Trần Quốc Bảo', citizenId: '079090000003', age: '38', gender: 'MALE' },
  lan: { fullName: 'Phạm Thị Lan', citizenId: '079090000004', age: '36', gender: 'FEMALE' },
  han: { fullName: 'Trần Gia Hân', age: '7', gender: 'FEMALE', child: true },
  nam: { fullName: 'Hoàng Văn Nam', citizenId: '079090000005', age: '45', gender: 'MALE' },
  oanh: { fullName: 'Đỗ Thị Oanh', citizenId: '079090000006', age: '52', gender: 'FEMALE' },
  huy: { fullName: 'Bùi Quang Huy', citizenId: '079090000007', age: '34', gender: 'MALE' },
  diep: { fullName: 'Vũ Ngọc Diệp', citizenId: '079090000008', age: '29', gender: 'FEMALE' },
};

// ---------- khung test ----------
// SWAP=anh:diep,bao:diep: chỉ để chạy lại một phần trên DB đã dùng hết người (thay bằng người dự phòng); chạy chuẩn thì không đặt biến này.
for (const pair of (process.env.SWAP || '').split(',').filter(Boolean)) { const [a, b] = pair.split(':'); Object.assign(P[a], P[b]); }
const results = []; // { n, title, status, notes[], shots[] }
const bugs = [];
let cur = null;
const log = (m) => console.log(`    ${m}`);
function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAIL: ${msg}`);
  log(`ok: ${msg}`);
}
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const has = (text, re) => (re instanceof RegExp ? re.test(norm(text)) : norm(text).includes(re));
function assertText(text, re, msg) {
  if (!has(text, re)) throw new Error(`ASSERT FAIL: ${msg} (mong đợi ${re}; thực tế: "${norm(text).slice(0, 400)}")`);
  log(`ok: ${msg}`);
}
const bug = (b) => { bugs.push({ scenario: cur?.n, ...b }); console.log(`    !! BUG: ${b.title}`); };

async function shot(page, name, focusTestId) {
  if (focusTestId) await page.getByTestId(focusTestId).first().evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
  cur.seq = (cur.seq || 0) + 1;
  const f = `S${cur.n}-${String(cur.seq).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: path.join(EVID, f) });
  cur.shots.push(f);
  log(`ảnh: ${f}`);
  return f;
}

async function scenario(n, title, fn) {
  if (ONLY.length && !ONLY.includes(String(n))) return;
  cur = { n, title, status: 'PASS', notes: [], shots: [] };
  results.push(cur);
  console.log(`\n=== S${n}: ${title}`);
  try { await fn(); } catch (e) {
    cur.status = 'FAIL'; cur.notes.push(e.message.split('\n')[0]);
    console.log(`    FAIL: ${e.message.split('\n')[0]}`);
    await shot(e.page || lastPage, `s${n}-FAIL`).catch(() => {});
  }
  for (const c of ctxs.splice(0)) await c.close().catch(() => {});
}

let browser;
let lastPage;
const ctxs = [];
const payLinks = [];
const pageErrors = [];
let n429 = 0;
let verifyBugSeen = false;
let shimUsed = false;
// BUG đã biết (xem README cuối báo cáo): POST /subsidy/verify trả 500 khi mọi hành khách hợp lệ. Khi gặp 500, dựng lại kết quả verify bằng
// POST /bookings/quote (cùng planSubsidy, đủ dòng phòng thật) để các kịch bản sau vẫn chạy. Đặt VERIFY_SHIM=0 để tắt. Mọi lần dùng đều được ghi là BUG.
function installVerifyShim(page) {
  let lastQuote = null;
  page.on('request', (r) => { if (r.method() === 'POST' && /\/api\/v1\/bookings\/quote$/.test(r.url())) { const b = r.postDataJSON(); if (b && !b.benefit) lastQuote = b; } });
  page.route('**/api/v1/subsidy/verify', async (route) => {
    const resp = await route.fetch();
    if (resp.status() < 500 || process.env.VERIFY_SHIM === '0') return route.fulfill({ response: resp });
    const body = await resp.text();
    if (!verifyBugSeen) {
      verifyBugSeen = true;
      bug({ title: 'POST /api/v1/subsidy/verify trả 500 INTERNAL_ERROR khi mọi hành khách hợp lệ (không thể bấm "Áp dụng ưu đãi" bằng luồng thường)', detail: `Phản hồi: ${body.slice(0, 200)}. Nguyên nhân (log API): RangeError "The number 2251799813685247.8 cannot be converted to a BigInt" tại allocateProportional (services/finance/subsidy/index.ts:80) do api/modules/subsidy/subsidy.router.ts:29 truyền grossVnd = Number.MAX_SAFE_INTEGER / 4 (không phải số nguyên). Sửa: Math.floor(...). Test tạm dựng kết quả verify từ /bookings/quote (shim) để chạy tiếp.` });
    }
    shimUsed = true;
    const benefit = route.request().postDataJSON();
    const q = await page.request.post(`${BASE}/api/v1/bookings/quote`, { data: { ...lastQuote, benefit } });
    const j = await q.json();
    const subsidy = q.ok() ? j.subsidy : j.error?.details?.subsidy;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ subsidy }) });
  });
}

// API công khai/đăng nhập dùng chung strictRateLimit 10 yêu cầu/phút/IP: chờ để không tự gây 429.
const strictHits = [];
async function budget(n = 1) {
  for (;;) {
    const now = Date.now();
    while (strictHits.length && now - strictHits[0] > 62_000) strictHits.shift();
    if (strictHits.length + n <= 6) return; // dư địa cho client khác dùng chung IP
    await new Promise((r) => setTimeout(r, 1000));
  }
}
const apiErrors = [];
async function newPage(ctxOpts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...ctxOpts });
  // BUG môi trường: payUrl mock trỏ về http://localhost:5174 (hệ thống thật, KHÔNG được chạm). Chặn và chuyển về web thử (5199) hoặc bỏ (khách bỏ dở).
  await ctx.route(/^https?:\/\/(localhost|127\.0\.0\.1):5174\//, (route) => {
    const u = new URL(route.request().url());
    payLinks.push(u.toString());
    if (ctx.payMode === 'abort') return route.fulfill({ status: 204 }); // 204: trang hiện tại giữ nguyên (khách chưa thanh toán)
    return route.fulfill({ status: 302, headers: { location: `${BASE}${u.pathname}${u.search}` } });
  });
  const page = await ctx.newPage();
  lastPage = page;
  ctxs.push(ctx);
  page.on('pageerror', (e) => { pageErrors.push(e.message.slice(0, 200)); });
  installVerifyShim(page);
  page.on('request', (r) => { if (/\/api\/v1\/(subsidy\/(benefit|verify)|auth\/login|bookings\/lookup|payments\/link|change-requests|shuttle|support|flights\/)/.test(r.url())) strictHits.push(Date.now()); });
  page.on('console', (m) => { if (m.type() === 'error') apiErrors.push(`[console] ${m.text().slice(0, 200)}`); });
  page.on('response', async (r) => {
    if (r.status() === 429) n429 += 1;
    if (r.url().includes('/api/v1/') && r.status() >= 400) {
      const body = await r.text().catch(() => '');
      apiErrors.push(`[${r.status()}] ${r.request().method()} ${r.url().replace(BASE, '')} ${body.slice(0, 300)}`);
    }
  });
  return page;
}
const fail = (page, msg) => Object.assign(new Error(msg), { page });

// ---------- đăng nhập nhân sự ----------
async function staffLogin(page, email) {
  for (let i = 0; i < 3; i++) {
    await budget(2);
    await page.goto(`${BASE}/dang-nhap`);
    await page.getByRole('button', { name: 'Nhân sự' }).click();
    await page.getByTestId('staff-email').fill(email);
    await page.locator('#s-pw').fill(PW);
    await page.getByTestId('staff-submit').click();
    const ok = await page.waitForURL('**/quan-tri', { timeout: 15000 }).then(() => true, () => false);
    if (ok) { await page.waitForSelector('[data-testid^="tab-"]'); return; }
    log('đăng nhập không qua (có thể 429): chờ 65s rồi thử lại');
    await new Promise((r) => setTimeout(r, 65_000)); strictHits.length = 0;
  }
  throw new Error(`không đăng nhập được ${email}`);
}
const tab = async (page, id) => { await page.getByTestId(`tab-${id}`).click(); await page.waitForTimeout(800); };
const vndNum = (s) => Number(String(s).replace(/[^\d]/g, ''));

// ---------- chính sách ----------
async function policyCards(page) {
  await page.getByTestId('subsidy-policies').waitFor();
  const cards = page.getByTestId('policy-version');
  const n = await cards.count();
  const out = [];
  for (let i = 0; i < n; i++) out.push(norm(await cards.nth(i).innerText()));
  return out;
}
const activeCard = async (page) => (await policyCards(page)).find((t) => /Đang áp dụng/.test(t) && /HAN/.test(t) || /Đang áp dụng/.test(t));

async function createPolicy(page, { adult = '299000', child = '150000', delay = '120', budget = '20000000', waive = true, allowCancelled = true }) {
  await page.getByTestId('subsidy-new').click();
  await page.getByTestId('subsidy-create').waitFor();
  const f = page.getByTestId('subsidy-create');
  await page.locator('#sp-ap').selectOption('HAN');
  await page.locator('#sp-from').fill(TODAY);
  await page.locator('#sp-bud').fill(budget);
  await page.locator('#sp-t0-minDelayMinutes').fill(delay);
  await page.locator('#sp-t0-minDistanceKm').fill('0');
  await page.locator('#sp-t0-adultVnd').fill(adult);
  await page.locator('#sp-t0-childVnd').fill(child);
  await page.locator('#sp-t0-infantVnd').fill('0');
  const setCb = async (label, v) => { const cb = f.getByLabel(label); if ((await cb.isChecked()) !== v) await cb.setChecked(v); };
  await setCb(/Trẻ em được hưởng/, true);
  await setCb(/Em bé được hưởng/, false);
  await setCb(/Chuyến bị hủy/, allowCancelled);
  await setCb(/Miễn phí dịch vụ AIRREST/, waive);
  await setCb(/Kích hoạt ngay/, true);
  await shot(page, 'policy-form-filled');
  await f.getByTestId('subsidy-create-submit').click();
  await page.getByRole('button', { name: 'Kích hoạt', exact: true }).click(); // ConfirmDialog
  const closed = await f.waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false);
  if (closed) { await page.waitForTimeout(800); return { ok: true }; }
  const err = norm(await page.getByRole('dialog').first().innerText().catch(() => '')).slice(0, 300);
  await shot(page, 'policy-create-FAILED');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await f.waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
  return { ok: false, err };
}

// ---------- đặt phòng của khách ----------
let HOTEL_ID;
async function hotelId() {
  if (HOTEL_ID) return HOTEL_ID;
  const r = await fetch(`${BASE}/api/v1/hotels?q=Demo`);
  const j = await r.json();
  HOTEL_ID = j.items.find((h) => h.code === 'DEMO-SUB').id;
  return HOTEL_ID;
}
// Mở trang khách sạn, chọn phòng, mở modal đặt phòng. nights: số đêm; checkInPlus: lệch ngày nhận phòng so với hôm nay.
async function openBooking(page, { room, qty = 1, nights = 1, checkInPlus = 0, adults, children = 0 }) {
  await page.goto(`${BASE}/khach-san/${await hotelId()}`);
  await page.locator('h1').waitFor();
  if (checkInPlus) {
    await page.locator('input[aria-label="Ngày nhận phòng"]').fill(vnDate(checkInPlus));
    await page.locator('input[aria-label="Ngày trả phòng"]').fill(vnDate(checkInPlus + nights));
  } else if (nights !== 1) await page.locator('input[aria-label="Ngày trả phòng"]').fill(vnDate(nights));
  await page.waitForTimeout(1000);
  const row = page.getByTestId('detail-room').filter({ hasText: room });
  await row.getByTestId('room-qty').selectOption(String(qty));
  await page.getByTestId('room-summary').getByRole('button').click();
  const dlg = page.getByRole('dialog', { name: 'Tạo booking' });
  await dlg.waitFor();
  if (adults != null) await setGuests(page, adults, children);
  return dlg;
}
async function setGuests(page, adults, children) {
  const panel = page.getByTestId('guests-panel');
  const cnt = async (i) => Number(await panel.locator('output').nth(i).innerText());
  const step = async (kind, label, target) => {
    for (let i = 0; i < 10 && (await cnt(kind)) !== target; i++) {
      const dir = (await cnt(kind)) < target ? 'Tăng' : 'Giảm';
      const b = panel.getByRole('button', { name: `${dir} ${label}` });
      if (await b.isDisabled()) break;
      await b.click();
    }
  };
  // giảm trước, tăng sau để không chạm trần sức chứa tạm thời
  await step(1, 'trẻ em', children); await step(0, 'người lớn', adults);
  await step(1, 'trẻ em', children);
  assert((await cnt(0)) === adults && (await cnt(1)) === children, `số khách đặt là ${adults} người lớn + ${children} trẻ em`);
}
async function checkFlight(page, code, date = TODAY) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await budget(1);
    const before = n429;
    await page.getByTestId('benefit-flight').fill(code);
    await page.getByTestId('benefit-date').fill(date);
    await page.getByTestId('benefit-check').click();
    const m = page.getByTestId('benefit-modal');
    await m.waitFor();
    await page.waitForFunction(() => !document.querySelector('[data-testid="benefit-modal"] [role="status"]'), null, { timeout: 15000 });
    if (n429 === before) return m;
    log('429 (giới hạn 10 yêu cầu/phút/IP, có thể do client khác dùng chung IP): chờ 65s rồi thử lại');
    await closeBenefitModal(page);
    strictHits.length = 0; strictHits.push(...Array(9).fill(Date.now()));
    await new Promise((r) => setTimeout(r, 65_000));
    strictHits.length = 0;
  }
  throw new Error('bị giới hạn tần suất (429) liên tục khi kiểm tra quyền lợi');
}
async function fillPerson(page, kind, i, p) {
  const id = (f) => page.getByTestId(`${kind}-${i}-${f}`);
  await id('fullName').fill(p.fullName);
  if (kind === 'adult') await id('citizenId').fill(p.citizenId);
  await id('age').fill(p.age);
  await id('gender').selectOption(p.gender);
}
async function fillPeople(page, people) {
  let a = 0; let c = 0;
  for (const p of people) { if (p.child) await fillPerson(page, 'child', c++, p); else await fillPerson(page, 'adult', a++, p); }
}
const closeBenefitModal = (page) => page.getByTestId('benefit-modal').getByRole('button', { name: 'Đóng' }).first().click();
async function verify(page, people) {
  await fillPeople(page, people);
  for (let attempt = 0; attempt < 3; attempt++) {
    await budget(1);
    const before = n429;
    await page.getByTestId('benefit-verify').click();
    await page.waitForTimeout(300);
    await page.waitForFunction(() => { const m = document.querySelector('[data-testid="benefit-modal"]'); return m && !/Đang xác minh/.test(m.innerText) && (m.querySelector('[data-testid="benefit-verdict"]') || m.querySelector('[role="alert"]')); }, null, { timeout: 15000 });
    if (n429 === before) return page.getByTestId('benefit-modal');
    log('429 khi xác minh: chờ 65s rồi thử lại');
    strictHits.length = 0; strictHits.push(...Array(9).fill(Date.now()));
    await new Promise((r) => setTimeout(r, 65_000));
    strictHits.length = 0;
  }
  throw new Error('bị giới hạn tần suất (429) liên tục khi xác minh');
}
async function applyBenefit(page) { await page.getByTestId('benefit-apply').click(); await page.getByTestId('benefit-modal').waitFor({ state: 'detached' }); }
async function summaryText(page) {
  const s = page.getByTestId('price-summary');
  await page.waitForFunction(() => /Tổng tiền|Khách thanh toán/.test(document.querySelector('[data-testid="price-summary"]')?.innerText || ''), null, { timeout: 15000 });
  await page.waitForTimeout(500);
  return norm(await s.innerText());
}
async function fillContact(page, name) {
  await page.locator('input[name=passengerName]').fill(name);
  await page.locator('input[name=phone]').fill(PHONE);
  await page.locator('input[name=email]').fill('e2e.finance@example.com');
}
async function submitBooking(page, pay = 'AT_HOTEL') {
  await page.locator(`input[name=paymentMethod][value=${pay}]`).check({ force: true });
  await page.getByRole('dialog', { name: 'Tạo booking' }).getByRole('button', { name: /^Đặt phòng/ }).click();
}
async function bookingResult(page) {
  await page.getByTestId('copy-code').waitFor({ timeout: 20000 });
  const dlg = page.getByRole('dialog', { name: 'Tạo booking' });
  const text = norm(await dlg.innerText());
  const code = /Mã booking ([A-Z0-9-]+)/.exec(text)?.[1];
  return { text, code, total: norm(await page.getByTestId('result-total').innerText()), subsidy: (await page.getByTestId('result-subsidy').count()) ? norm(await page.getByTestId('result-subsidy').innerText()) : null };
}
const CODES = {};


// Giao diện tạo phiên bản luôn dùng policyCode mặc định của API (không có ô chọn), seed dùng DEMO_SUBSIDY: hai mã chính sách khác nhau cùng ACTIVE cho HAN.
const UI_CODE = 'AIRPORT_DISRUPTION_SUBSIDY';
const parseCards = (cards) => cards.map((t) => { const m = /^(\S+) · v(\d+) (Đang áp dụng|Đã thay thế|Nháp)/.exec(t); return m && { code: m[1], ver: Number(m[2]), st: m[3], t }; }).filter(Boolean);
const maxVer = (cards, code) => Math.max(0, ...parseCards(cards).filter((c) => c.code === code).map((c) => c.ver));
const activeOf = (cards, code = UI_CODE) => parseCards(cards).find((c) => c.code === code && c.st === 'Đang áp dụng');
async function openPolicyForm(page) {
  await page.getByTestId('subsidy-new').click();
  await page.getByTestId('subsidy-create').waitFor();
  await page.waitForTimeout(800);
}
const airportOptions = async (page) => (await page.locator('#sp-ap option').allInnerTexts()).filter((t) => !/^Chọn sân bay/.test(t));
const SEED_RE = [/299\.000đ/, /150\.000đ/, /20\.000\.000đ/, /Miễn phí dịch vụ AIRREST Có/, /Chậm từ \(phút\).*120/];
function assertSeedEquivalent(card, who) { for (const re of SEED_RE) assertText(card, re, `${who}: chính sách ACTIVE khớp ${re}`); }
const apiLogin = async (email) => {
  for (let i = 0; i < 3; i++) {
    await budget(1);
    const t = await apiLoginOnce(email);
    if (t) return t;
    log('đăng nhập API bị 429: chờ 65s'); await new Promise((r) => setTimeout(r, 65_000)); strictHits.length = 0;
  }
  throw new Error(`không đăng nhập API được: ${email}`);
};
const apiLoginOnce = async (email) => { const r = await fetch(`${BASE}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW }) }); strictHits.push(Date.now()); return (await r.json()).token; };
const apiGet = async (token, url) => { const r = await fetch(`${BASE}${url}`, { headers: { authorization: `Bearer ${token}` } }); return { status: r.status, body: await r.json().catch(() => null) }; };

// Tab chính sách của payer: thử mở bằng UI, trả true nếu màn hình hiển thị được.
async function payerPolicyTab(email) {
  const page = await newPage();
  await staffLogin(page, email);
  const errs0 = pageErrors.length;
  await page.getByTestId('tab-payerSubsidyPolicies').click();
  const ok = await page.getByTestId('subsidy-policies').waitFor({ timeout: 6000 }).then(() => true, () => false);
  if (!ok) {
    await shot(page, `payer-${email.split('@')[0]}-tab-blank-crash`);
    bug({ title: `Payer (${email}) bấm tab "Chính sách ưu đãi" -> trang trắng (crash React)`, detail: `Lỗi trang: ${pageErrors.slice(errs0).join(' | ') || '(xem console)'} - "React is not defined" ở apps/web/src/components/admin/index.jsx dòng 16 (PayerSubsidyPolicies = () => <SubsidyPolicies .../>) vì file không import React (cũng lỗi tab "Công nợ subsidy phải trả" dòng 18). Payer không thể xem/tạo chính sách bằng UI.` });
  }
  return { page, ok };
}

async function scenarios() {
  await scenario(1, 'Cấu hình chính sách (payer / payer khóa trạm / admin)', async () => {
    const pol = await payerPolicyTab('payer.policy@demo.airrest.vn');
    let creator = pol.page; let creatorWho = 'payer.policy';
    if (pol.ok) {
      await shot(pol.page, 'payer-policy-before');
      await openPolicyForm(pol.page);
      const opts = await airportOptions(pol.page);
      assert(opts.length === 1 && /^HAN/.test(opts[0]), `dropdown sân bay của payer.policy chỉ có HAN (${JSON.stringify(opts)})`);
      await shot(pol.page, 'payer-policy-form-airports');
      await pol.page.keyboard.press('Escape');
      await pol.page.getByTestId('subsidy-create').waitFor({ state: 'detached' });
    } else {
      creator = await newPage(); creatorWho = 'sysadmin (thay cho payer vì UI payer lỗi)';
      await staffLogin(creator, 'sysadmin@demo.airrest.vn');
      await tab(creator, 'subsidyPolicies');
    }
    const cards0 = await policyCards(creator);
    const seed = activeOf(cards0, 'DEMO_SUBSIDY');
    assert(seed, 'có chính sách seed DEMO_SUBSIDY đang ACTIVE cho HAN'); assertSeedEquivalent(seed.t, 'seed');
    const v0 = maxVer(cards0, UI_CODE);
    await shot(creator, 'policy-before-new-version');
    const made = await createPolicy(creator, {});
    let createFailed = null;
    if (!made.ok) {
      createFailed = `Tạo phiên bản mới v${v0 + 1} và kích hoạt bị lỗi (form không đóng): ${made.err}`;
      bug({ title: 'Kích hoạt phiên bản chính sách mới cùng ngày với phiên bản ACTIVE hiện tại -> POST /api/v1/admin/subsidy-policies trả 500', detail: `UPDATE ... SET status='RETIRED', effective_to = <effectiveFrom mới> vi phạm CHECK finance_airport_subsidy_policy_dates (effective_to > effective_from) khi ngày hiệu lực mới = ngày hiệu lực của bản ACTIVE (form chỉ cho chọn ngày, nên cùng ngày là trường hợp thường gặp). Giao diện hiện lỗi chung, ví dụ: "${made.err.slice(0, 160)}". Mỗi mã chính sách chỉ kích hoạt được 1 lần/ngày.` });
    }
    const after = await policyCards(creator);
    const act1 = activeOf(after);
    if (!createFailed) {
      assert(act1 && act1.ver === v0 + 1, `phiên bản mới ${UI_CODE} v${v0 + 1} là ACTIVE (thực tế ${act1 && `v${act1.ver}`}) - tạo bởi ${creatorWho}`);
      if (v0) assert(parseCards(after).some((c) => c.code === UI_CODE && c.ver === v0 && c.st === 'Đã thay thế'), `v${v0} chuyển sang Đã thay thế`);
    } else assert(act1, `vẫn còn phiên bản ACTIVE ${UI_CODE} v${act1 && act1.ver}`);
    assertSeedEquivalent(act1.t, 'phiên bản ACTIVE');
    if (activeOf(after, 'DEMO_SUBSIDY')) log('LƯU Ý: bản seed DEMO_SUBSIDY vẫn ACTIVE song song (UI tạo mã chính sách khác); máy chủ chọn bản có effective_from mới nhất');
    await shot(creator, 'policy-after-active');
    const policyVer = act1.ver;

    const han = await payerPolicyTab('payer.han@demo.airrest.vn');
    if (han.ok) {
      await openPolicyForm(han.page);
      const opts = await airportOptions(han.page);
      assert(opts.length === 1 && /^HAN/.test(opts[0]), `payer.han chỉ thấy HAN (${JSON.stringify(opts)})`);
      await shot(han.page, 'payer-han-form-airports');
    }
    // Kiểm tra bổ sung mức API (KHÔNG thay thế UI): danh sách sân bay mà máy chủ cho mỗi payer
    for (const who of ['payer.policy', 'payer.han']) {
      const t = await apiLogin(`${who}@demo.airrest.vn`);
      const r = await apiGet(t, '/api/v1/payer/subsidy-policies/airports');
      const iata = (r.body?.items || []).map((a) => a.iata);
      log(`[API bổ sung] ${who}: GET /payer/subsidy-policies/airports -> ${r.status} ${JSON.stringify(iata)}`);
      assert(r.status === 200 && iata.length === 1 && iata[0] === 'HAN', `[API] ${who} chỉ được chọn sân bay HAN`);
    }
    const adm = await newPage();
    await staffLogin(adm, 'sysadmin@demo.airrest.vn');
    await tab(adm, 'subsidyPolicies');
    const a = activeOf(await policyCards(adm));
    assert(a && a.ver === policyVer, `admin thấy cùng phiên bản ACTIVE ${UI_CODE} v${policyVer}`);
    assertSeedEquivalent(a.t, 'admin');
    await shot(adm, 'admin-sees-policy');
    if (createFailed) throw new Error(createFailed);
    if (!pol.ok) throw new Error('Phần payer bằng UI KHÔNG làm được: trang trắng "React is not defined" (xem BUG); phần còn lại làm bằng admin/API');
  });

  await scenario(2, 'Khách tìm chuyến bay VJ701 / VJ703 / VJ704 / VJ702', async () => {
    const page = await newPage();
    await openBooking(page, { room: 'Phòng Demo 500K', adults: 1 });
    let m = await checkFlight(page, 'VJ701');
    let t = await m.innerText();
    assertText(t, 'Chuyến bay đủ điều kiện ưu đãi', 'VJ701 đủ điều kiện');
    assertText(t, 'Chậm: 300 phút', 'VJ701 chậm 300 phút');
    assertText(t, /Quãng đường: 1100 km/, 'VJ701 quãng đường 1100 km');
    assertText(t, /Người lớn \(từ 12 tuổi\): 299\.000đ/, 'người lớn 299.000đ');
    assertText(t, /Trẻ em \(2–11 tuổi\): 150\.000đ/, 'trẻ em 150.000đ');
    assertText(t, /Em bé.*không thuộc diện hưởng ưu đãi/, 'em bé không thuộc diện');
    await shot(page, 'flight-VJ701-eligible');
    await closeBenefitModal(page);
    for (const [code, re, why, name] of [
      ['VJ703', /không bị chậm\/hủy/, 'VJ703 đúng giờ: không đủ điều kiện (NOT_DISRUPTED)', 'VJ703-ontime'],
      ['VJ704', /chưa đạt ngưỡng/, 'VJ704 chậm 1h: dưới ngưỡng (BELOW_THRESHOLD)', 'VJ704-below'],
    ]) {
      m = await checkFlight(page, code);
      assertText(await m.innerText(), re, why);
      assert((await page.getByTestId('benefit-ineligible').count()) === 1, `${code}: hiện khối không đủ điều kiện`);
      await shot(page, `flight-${name}`);
      await closeBenefitModal(page);
    }
    m = await checkFlight(page, 'VJ702');
    t = await m.innerText();
    assertText(t, 'Chuyến bay đủ điều kiện ưu đãi', 'VJ702 (hủy chuyến) đủ điều kiện');
    assertText(t, /CANCELLED/, 'VJ702 trạng thái CANCELLED');
    assertText(t, /Người lớn \(từ 12 tuổi\): 299\.000đ/, 'VJ702 người lớn 299.000đ');
    await shot(page, 'flight-VJ702-cancelled-eligible');
  });

  await scenario(3, 'Xác minh thành công Nguyễn Minh Anh', async () => {
    const page = await newPage();
    await openBooking(page, { room: 'Phòng Demo 500K', adults: 1 });
    await checkFlight(page, 'VJ701');
    const m = await verify(page, [P.anh]);
    const t = await m.innerText();
    assertText(t, `Người lớn ${P.anh.fullName} · hợp lệ · ưu đãi 299.000đ`, `${P.anh.fullName} hợp lệ, ưu đãi 299.000đ`);
    assertText(t, 'Tất cả hành khách hợp lệ.', 'kết luận tất cả hợp lệ');
    await shot(page, 'verify-ok-minh-anh');
  });

  await scenario(4, 'Xác minh sai 1 người: nêu rõ người + trường sai, không áp ưu đãi, vẫn đặt không dùng ưu đãi', async () => {
    const page = await newPage();
    await openBooking(page, { room: 'Phòng Demo 500K', adults: 2, checkInPlus: 1 });
    await checkFlight(page, 'VJ701', TODAY);
    let m = await verify(page, [{ ...P.nam, citizenId: '079090009999' }, P.bao]);
    let t = await m.getByTestId('person-0').innerText();
    assertText(t, P.nam.fullName, 'dòng kết quả nêu đúng người sai (Nam)');
    assertText(t, /Sai: .*CCCD/, 'nêu đúng trường sai: CCCD');
    assertText(await m.getByTestId('person-1').innerText(), new RegExp(`${P.bao.fullName} · hợp lệ`), 'người đúng (Bảo) được đánh dấu hợp lệ');
    assertText(await m.innerText(), 'Có người chưa khớp nên ưu đãi không áp dụng cho cả đơn', 'thông báo không áp ưu đãi cho cả đơn');
    assert((await page.getByTestId('benefit-apply').count()) === 0, 'không có nút "Áp dụng ưu đãi"');
    await shot(page, 'verify-wrong-cccd');
    m = await verify(page, [P.nam, { ...P.bao, gender: P.bao.gender === 'MALE' ? 'FEMALE' : 'MALE' }]);
    t = await m.getByTestId('person-1').innerText();
    assertText(t, P.bao.fullName, 'lần 2: nêu đúng người sai (Bảo)');
    assertText(t, /Sai: .*Giới tính/, 'lần 2: nêu đúng trường sai: Giới tính');
    assertText(await m.getByTestId('person-0').innerText(), new RegExp(`${P.nam.fullName} · hợp lệ`), 'lần 2: Nam hợp lệ');
    await shot(page, 'verify-wrong-gender');
    await m.getByRole('button', { name: 'Đặt không dùng ưu đãi' }).click();
    await page.getByTestId('benefit-modal').waitFor({ state: 'detached' });
    assert((await page.getByTestId('benefit-applied').count()) === 0, 'không có ưu đãi được áp dụng');
    const sum = await summaryText(page);
    assert(!/Ưu đãi sân bay/.test(sum), 'bảng giá không có dòng Ưu đãi sân bay');
    assertText(sum, /Tiền phòng 500\.000đ/, 'tiền phòng 500.000đ');
    await fillContact(page, P.nam.fullName);
    await shot(page, 'no-benefit-after-verify-fail');
    await submitBooking(page, 'AT_HOTEL');
    const r = await bookingResult(page);
    assert(r.subsidy === null, 'kết quả đặt phòng không có dòng ưu đãi');
    assertText(r.text, /Tiền phòng 500\.000đ/, 'kết quả: tiền phòng 500.000đ');
    const fee = vndNum(/Phí dịch vụ ([\d.]+)đ/.exec(r.text)[1]);
    assert(vndNum(r.total) === 500000 + fee, `kết quả: tổng tiền ${r.total} = 500.000đ + phí dịch vụ ${fee}đ (không ưu đãi)`);
    log(`mã đơn: ${r.code}`);
    await shot(page, 'booking-done-no-benefit-after-verify-fail');
  });

  // Đặt phòng có ưu đãi: mở form, chọn chuyến, xác minh, áp dụng. Trả modal đặt phòng.
  const benefitFlow = async (page, o) => {
    await openBooking(page, o);
    await checkFlight(page, o.flight || 'VJ701', TODAY);
    const m = await verify(page, o.people);
    if (o.expectOk !== false) {
      assertText(await m.innerText(), 'Tất cả hành khách hợp lệ.', `xác minh hợp lệ cho ${o.people.map((x) => x.fullName).join(', ')}`);
      await shot(page, `${o.name}-verified`);
      await applyBenefit(page);
      assert((await page.getByTestId('benefit-applied').count()) === 1, 'hiện thông báo "Đã xác minh ... Ưu đãi sẽ trừ vào giá bên dưới"');
    }
  };

  await scenario(5, 'Phòng 500K + Minh Anh: ưu đãi 299.000đ, khách trả 201.000đ (thanh toán tại khách sạn)', async () => {
    const page = await newPage();
    await benefitFlow(page, { name: 's5', room: 'Phòng Demo 500K', adults: 1, people: [P.anh] });
    const sum = await summaryText(page);
    assertText(sum, /Tiền phòng 500\.000đ/, 'tiền phòng 500.000đ');
    assertText(sum, /Phí dịch vụ 0đ/, 'phí dịch vụ 0đ (được miễn)');
    assertText(sum, /Ưu đãi sân bay -299\.000đ/, 'ưu đãi sân bay -299.000đ');
    assertText(sum, /Khách thanh toán 201\.000đ/, 'khách thanh toán 201.000đ');
    assert((await page.getByTestId('benefit-limit').count()) === 0, 'không có cảnh báo giới hạn (ưu đãi đủ 299.000đ)');
    await fillContact(page, P.anh.fullName);
    await shot(page, 's5-price-summary', 'price-summary');
    await submitBooking(page, 'AT_HOTEL');
    const r = await bookingResult(page);
    assertText(r.text, /Tiền phòng 500\.000đ/, 'kết quả: tiền phòng 500.000đ');
    assertText(r.subsidy, /-299\.000đ/, `kết quả: ưu đãi ${r.subsidy}`);
    assertText(r.total, /201\.000đ/, `kết quả: khách thanh toán ${r.total}`);
    assertText(r.text, 'Khách thanh toán', 'nhãn "Khách thanh toán"');
    CODES.s5 = r.code; log(`mã đơn S5: ${r.code}`);
    await shot(page, 's5-booking-result-at-hotel');
  });

  await scenario(6, 'Phòng 200K + Lê Thu Hà: ưu đãi thực tế 200.000đ (giới hạn bởi tiền phòng), khách trả 0đ', async () => {
    const page = await newPage();
    await benefitFlow(page, { name: 's6', room: 'Phòng Demo 200K', adults: 1, people: [P.ha] });
    const sum = await summaryText(page);
    assertText(sum, /Tiền phòng 200\.000đ/, 'tiền phòng 200.000đ');
    assertText(sum, /Ưu đãi sân bay -200\.000đ/, 'ưu đãi thực tế -200.000đ');
    assertText(sum, /Khách thanh toán Không phải thanh toán/, 'Khách thanh toán: Không phải thanh toán');
    const note = await page.getByTestId('benefit-limit').innerText();
    assertText(note, /Quyền lợi theo chính sách 299\.000đ nhưng thực tế được áp dụng 200\.000đ vì tiền phòng thấp hơn/, 'cảnh báo bị giới hạn bởi tiền phòng (299.000đ -> 200.000đ)');
    assertText(note, /0đ \(không phải thanh toán\)/, 'cảnh báo nêu khách trả 0đ');
    await fillContact(page, P.ha.fullName);
    await shot(page, 's6-limited-by-room', 'benefit-limit');
    await submitBooking(page, 'AT_HOTEL');
    const r = await bookingResult(page);
    assertText(r.subsidy, /-200\.000đ/, `kết quả: ưu đãi ${r.subsidy}`);
    assertText(r.total, 'Không phải thanh toán', `kết quả: ${r.total}`);
    CODES.s6 = r.code; log(`mã đơn S6: ${r.code}`);
    await shot(page, 's6-booking-result');
  });

  // S9a: đơn ONLINE (SePay mock) của Nam, KHÔNG thanh toán -> ưu đãi vẫn được giữ cho tới khi hết hạn giữ chỗ (S9b kiểm tra nhả).
  const S9 = { code: process.env.S9A_CODE, expiresAt: process.env.S9A_EXPIRES_ISO ? Date.parse(process.env.S9A_EXPIRES_ISO) : 0 };
  await scenario('9a', 'Đơn online (SePay mock) của Hoàng Văn Nam, bỏ dở thanh toán: ưu đãi đang được giữ', async () => {
    const page = await newPage();
    page.context().payMode = 'abort'; // khách đóng tab ở cổng thanh toán
    await benefitFlow(page, { name: 's9a', room: 'Phòng Demo 500K', adults: 1, people: [P.nam] });
    const sum = await summaryText(page);
    assertText(sum, /Tiền phòng 500\.000đ/, 'tiền phòng 500.000đ');
    assertText(sum, /Ưu đãi sân bay -299\.000đ/, 'ưu đãi -299.000đ');
    assertText(sum, /Khách thanh toán 201\.000đ/, 'khách thanh toán online 201.000đ');
    await fillContact(page, P.nam.fullName);
    await shot(page, 'online-price-summary', 'price-summary');
    await submitBooking(page, 'SEPAY');
    const r = await bookingResult(page);
    assertText(r.subsidy, /-299\.000đ/, `kết quả: ưu đãi ${r.subsidy}`);
    assertText(r.total, /201\.000đ/, `kết quả: khách thanh toán online ${r.total}`);
    assertText(r.text, /Số tiền thanh toán online: 201\.000đ/, 'nêu số tiền thanh toán online 201.000đ');
    // Màn kết quả không có đồng hồ đếm ngược: kiểm trạng thái 'Chờ thanh toán' + nút SePay, rồi lấy hạn giữ chỗ từ API admin.
    assertText(r.text, /Chờ thanh toán/, 'đơn ở trạng thái Chờ thanh toán');
    assertText(r.text, /Thanh toán qua SePay/, 'có nút thanh toán SePay');
    const admTok = await apiLogin('finance.admin@demo.airrest.vn');
    const list = await (await fetch(`${BASE}/api/v1/admin/bookings?code=${encodeURIComponent(r.code)}`, { headers: { authorization: `Bearer ${admTok}` } })).json();
    const exp = list.items?.[0]?.expiresAt;
    assert(exp, 'đơn chờ thanh toán có hạn giữ chỗ (expiresAt) trên API');
    S9.code = r.code; S9.expiresAt = Date.parse(exp);
    log(`mã đơn ${r.code}; hết hạn giữ chỗ lúc ${new Date(S9.expiresAt).toISOString()}; liên kết cổng (bị chặn vì trỏ localhost:5174): ${payLinks.at(-1)}`);
    await shot(page, 'online-booking-pending-payment');
  });

  // Mở chi tiết đơn trong admin, trả về panel "Ưu đãi sân bay" dạng { text, rows }.
  const adminPanel = async (adm, code) => {
    await tab(adm, 'bookings');
    await adm.getByTestId('f-code').fill(code);
    await adm.getByTestId('f-apply').click();
    await adm.getByTestId('open-booking').first().click();
    const panel = adm.getByTestId('booking-subsidy');
    await panel.waitFor();
    await adm.waitForFunction(() => !/Đang tải…/.test(document.querySelector('[data-testid="booking-subsidy"]')?.innerText || ''), null, { timeout: 15000 });
    const rows = [];
    const trs = panel.locator('tbody tr');
    for (let i = 0; i < await trs.count(); i++) rows.push((await trs.nth(i).locator('td').allInnerTexts()).map(norm));
    return { panel, text: norm(await panel.innerText()), rows, detail: norm(await adm.getByTestId('booking-detail').innerText()) };
  };

  await scenario(7, 'Nhiều người: Trần Quốc Bảo + Phạm Thị Lan + bé Trần Gia Hân -> tổng ưu đãi 748.000đ', async () => {
    const page = await newPage();
    await openBooking(page, { room: 'Phòng Demo 500K', qty: 2, adults: 2, children: 1 });
    await checkFlight(page, 'VJ701', TODAY);
    const m = await verify(page, [P.bao, P.lan, P.han]);
    const t = await m.innerText();
    assertText(await m.getByTestId('person-0').innerText(), /Trần Quốc Bảo · hợp lệ · ưu đãi 299\.000đ/, 'Bảo (người lớn) 299.000đ');
    assertText(await m.getByTestId('person-1').innerText(), /Phạm Thị Lan · hợp lệ · ưu đãi 299\.000đ/, 'Lan (người lớn) 299.000đ');
    assertText(await m.getByTestId('person-2').innerText(), /Trần Gia Hân · hợp lệ · ưu đãi 150\.000đ/, 'bé Hân (trẻ em) 150.000đ');
    assertText(t, 'Tất cả hành khách hợp lệ.', 'tất cả hợp lệ');
    await shot(page, 'verify-family');
    await applyBenefit(page);
    const sum = await summaryText(page);
    assertText(sum, /Tiền phòng 1\.000\.000đ/, 'tiền phòng 2 phòng 500K = 1.000.000đ');
    assertText(sum, /Ưu đãi sân bay -748\.000đ/, 'tổng ưu đãi -748.000đ (299+299+150)');
    assertText(sum, /Khách thanh toán 252\.000đ/, 'khách thanh toán 252.000đ');
    assert((await page.getByTestId('benefit-limit').count()) === 0, 'không bị giới hạn');
    await shot(page, 'family-summary-748', 'price-summary');
    log('S7 dừng ở bước báo giá (không đặt) để Bảo/Lan/Hân còn dùng cho S8');
  });

  await scenario(8, 'Nhiều phòng + nhiều đêm: 2 phòng 300K x 2 đêm, ưu đãi 748.000đ trên 1.200.000đ; panel admin phân bổ theo đêm', async () => {
    const page = await newPage();
    await benefitFlow(page, { name: 's8', room: 'Phòng Demo 300K', qty: 2, nights: 2, adults: 2, children: 1, people: [P.bao, P.lan, P.han] });
    const sum = await summaryText(page);
    assertText(sum, /Tiền phòng 1\.200\.000đ/, 'tiền phòng 2 phòng x 2 đêm x 300K = 1.200.000đ');
    assertText(sum, /Ưu đãi sân bay -748\.000đ/, 'ưu đãi -748.000đ');
    assertText(sum, /Khách thanh toán 452\.000đ/, 'khách thanh toán 452.000đ');
    await fillContact(page, P.bao.fullName);
    await shot(page, 's8-summary', 'price-summary');
    await submitBooking(page, 'AT_HOTEL');
    const r = await bookingResult(page);
    assertText(r.text, /Phòng Demo 300K × 2/, 'kết quả: 2 phòng');
    assertText(r.text, /Tiền phòng 1\.200\.000đ/, 'kết quả: tiền phòng 1.200.000đ');
    assertText(r.subsidy, /-748\.000đ/, `kết quả: ưu đãi ${r.subsidy}`);
    assertText(r.total, /452\.000đ/, `kết quả: khách thanh toán ${r.total}`);
    CODES.s8 = r.code; log(`mã đơn S8: ${r.code}`);
    await shot(page, 's8-booking-result');
    const adm = await newPage();
    await staffLogin(adm, 'sysadmin@demo.airrest.vn');
    const a = await adminPanel(adm, r.code);
    assertText(a.text, /Ưu đãi sân bay/, 'admin: có panel "Ưu đãi sân bay"');
    assertText(a.text, /(Giữ chỗ|Đã áp dụng)/, 'admin: trạng thái ưu đãi RESERVED/CONSUMED');
    assertText(a.text, /Ưu đãi được cấp 748\.000đ/, 'admin: ưu đãi được cấp 748.000đ');
    assertText(a.text, /Tiền phòng đủ điều kiện 1\.200\.000đ/, 'admin: tiền phòng đủ điều kiện 1.200.000đ');
    assertText(a.text, /Người hưởng 2 người lớn, 1 trẻ em/, 'admin: 2 người lớn, 1 trẻ em');
    assert(a.rows.length >= 2, `admin: bảng phân bổ có ${a.rows.length} dòng (nhiều đêm)`);
    const gross = a.rows.reduce((x, c) => x + vndNum(c[2]), 0); const sub = a.rows.reduce((x, c) => x + vndNum(c[3]), 0);
    log(`phân bổ: ${JSON.stringify(a.rows)}`);
    assert(sub === 748000, `admin: tổng ưu đãi phân bổ theo đêm = ${sub} (mong đợi 748000)`);
    assert(gross === 1200000, `admin: tổng giá phòng các dòng = ${gross} (mong đợi 1200000)`);
    assert(a.rows.every((c) => vndNum(c[3]) <= vndNum(c[2])), 'admin: ưu đãi mỗi đêm không vượt giá phòng đêm đó');
    await shot(adm, 'admin-booking-subsidy-panel', 'booking-subsidy');
  });

  await scenario(10, 'Dùng trùng: người đang giữ ưu đãi dùng lại -> báo đã sử dụng', async () => {
    const page = await newPage();
    await openBooking(page, { room: 'Phòng Demo 500K', adults: 1 });
    await checkFlight(page, 'VJ701', TODAY);
    const m = await verify(page, [P.anh]);
    const t = await m.getByTestId('person-0').innerText();
    assertText(t, P.anh.fullName, 'nêu đúng người bị chặn');
    assertText(t, /Đã được dùng ưu đãi cho chuyến bay này/, 'thông báo "đã được dùng ưu đãi" (ALREADY_USED)');
    assertText(await m.innerText(), 'Có người chưa khớp nên ưu đãi không áp dụng cho cả đơn', 'ưu đãi không áp dụng');
    assert((await page.getByTestId('benefit-apply').count()) === 0, 'không có nút Áp dụng ưu đãi');
    await shot(page, 'duplicate-already-used');
    await m.getByRole('button', { name: 'Đặt không dùng ưu đãi' }).click();
    const sum = await summaryText(page);
    assert(!/Ưu đãi sân bay/.test(sum), 'đặt không dùng ưu đãi: bảng giá không có ưu đãi');
  });

  const seedRules = (budgetVnd) => ({ tiers: [{ minDelayMinutes: 120, minDistanceKm: 0, adultVnd: 299000, childVnd: 150000, infantVnd: 0 }], ageRules: { infantMaxAge: 1, childMaxAge: 11 }, childEligible: true, infantEligible: false, allowCancelled: true, bookingCapVnd: null, budgetVnd, waiveServiceFee: true });
  // Dự phòng khi UI kích hoạt phiên bản cùng ngày bị lỗi 500: tạo qua API quản trị với mã DEMO_SUBSIDY và giờ hiệu lực = bây giờ (ghi rõ trong báo cáo).
  const apiPolicy = async (budgetVnd) => {
    const t = await apiLogin('sysadmin@demo.airrest.vn');
    const r = await fetch(`${BASE}/api/v1/admin/subsidy-policies`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` }, body: JSON.stringify({ airportCode: 'HAN', policyCode: 'DEMO_SUBSIDY', effectiveFrom: new Date(Date.now() - 1000).toISOString(), awardRules: seedRules(budgetVnd), activate: true }) });
    log(`[API dự phòng] POST /admin/subsidy-policies budget=${budgetVnd} -> ${r.status}`);
    assert(r.status === 201, `API dự phòng tạo chính sách ngân sách ${budgetVnd} thành công (status ${r.status})`);
  };
  let sameDayBugSeen = false;
  await scenario(11, 'Hết ngân sách: bản 2 chỉ nhận phần còn lại (hiện trước khi đặt), bản 3 bị từ chối; sau đó khôi phục chính sách', async () => {
    const adm = await newPage();
    await staffLogin(adm, 'sysadmin@demo.airrest.vn');
    let sum; let r;
    if (!process.env.S11_RESUME) { // S11_RESUME=1: chạy tiếp từ đơn 2 khi đơn 1 đã đặt (không tạo lại chính sách để không reset ngân sách)
    await tab(adm, 'subsidyPolicies');
    const made = await createPolicy(adm, { budget: '400000' });
    if (!made.ok) {
      if (!sameDayBugSeen) { sameDayBugSeen = true; bug({ title: 'Không thể đổi ngân sách chính sách bằng UI trong cùng ngày (kích hoạt phiên bản mới trả 500, xem S1)', detail: `Form hiện: "${made.err.slice(0, 120)}". Dùng API dự phòng để tiếp tục S11.` }); }
      await apiPolicy(400000);
    }
    await adm.reload(); await tab(adm, 'subsidyPolicies');
    const cards = await policyCards(adm);
    assert(cards.some((c) => /Đang áp dụng/.test(c) && /400\.000đ/.test(c)), 'admin thấy chính sách ACTIVE ngân sách 400.000đ');
    await shot(adm, 'budget-policy-400k');
    // A: Oanh nhận đủ 299.000đ
    const a = await newPage();
    await benefitFlow(a, { name: 's11a', room: 'Phòng Demo 500K', adults: 1, people: [P.oanh] });
    sum = await summaryText(a);
    assertText(sum, /Ưu đãi sân bay -299\.000đ/, 'đơn 1: ưu đãi đủ -299.000đ');
    assertText(sum, /Khách thanh toán 201\.000đ/, 'đơn 1: khách trả 201.000đ');
    await fillContact(a, P.oanh.fullName); await submitBooking(a, 'AT_HOTEL');
    r = await bookingResult(a);
    assertText(r.subsidy, /-299\.000đ/, `đơn 1 kết quả: ${r.subsidy}`);
    await shot(a, 'order1-full-299');
    }
    if (!process.env.S11_ONLY_RESTORE) {
    // B: Huy chỉ nhận phần còn lại 101.000đ, thấy TRƯỚC khi xác nhận
    const b = await newPage();
    await benefitFlow(b, { name: 's11b', room: 'Phòng Demo 500K', adults: 1, people: [P.huy] });
    sum = await summaryText(b);
    assertText(sum, /Ưu đãi sân bay -101\.000đ/, 'đơn 2: ưu đãi thực tế chỉ -101.000đ (phần ngân sách còn lại)');
    assertText(sum, /Khách thanh toán 399\.000đ/, 'đơn 2: khách trả 399.000đ');
    const note = await b.getByTestId('benefit-limit').innerText();
    assertText(note, /Quyền lợi theo chính sách 299\.000đ nhưng thực tế được áp dụng 101\.000đ vì ngân sách chính sách không đủ/, 'đơn 2: lý do "ngân sách" hiện TRƯỚC khi xác nhận');
    await shot(b, 'order2-reduced-101-before-confirm', 'benefit-limit');
    await fillContact(b, P.huy.fullName); await submitBooking(b, 'AT_HOTEL');
    r = await bookingResult(b);
    assertText(r.subsidy, /-101\.000đ/, `đơn 2 kết quả: ${r.subsidy}`);
    assertText(r.total, /399\.000đ/, `đơn 2 kết quả: khách trả ${r.total}`);
    await shot(b, 'order2-result');
    // C: ngân sách đã hết
    const c = await newPage();
    await openBooking(c, { room: 'Phòng Demo 500K', adults: 1 });
    const m = await checkFlight(c, 'VJ701', TODAY);
    assertText(await m.innerText(), /Ngân sách ưu đãi của sân bay đã hết/, 'đơn 3: bị từ chối, thông báo ngân sách đã hết (BUDGET_EXHAUSTED)');
    assert((await c.getByTestId('benefit-ineligible').count()) === 1 && (await c.getByTestId('benefit-verify').count()) === 0, 'đơn 3: không cho nhập hành khách / xác minh');
    await shot(c, 'order3-budget-exhausted');
    }
    // khôi phục
    await apiPolicy(20000000);
    await adm.reload(); await tab(adm, 'subsidyPolicies');
    const after = await policyCards(adm);
    const restored = after.filter((x) => /^DEMO_SUBSIDY · v\d+ Đang áp dụng/.test(x));
    assert(restored.length === 1, 'đúng 1 bản DEMO_SUBSIDY ACTIVE sau khôi phục');
    assertSeedEquivalent(restored[0], 'chính sách đã khôi phục');
    await shot(adm, 'policy-restored-20m');
    const d = await newPage();
    await openBooking(d, { room: 'Phòng Demo 500K', adults: 1 });
    const m2 = await checkFlight(d, 'VJ701', TODAY);
    assertText(await m2.innerText(), /Người lớn \(từ 12 tuổi\): 299\.000đ/, 'sau khôi phục: VJ701 lại có ưu đãi người lớn 299.000đ');
    await shot(d, 'after-restore-benefit-ok');
  });

  await scenario(12, 'Đặt phòng không dùng ưu đãi: giá = giá phòng đầy đủ', async () => {
    const page = await newPage();
    await openBooking(page, { room: 'Phòng Demo 500K', adults: 1, checkInPlus: 3 });
    await fillContact(page, 'Khách Không Ưu Đãi');
    const sum = await summaryText(page);
    assert(!/Ưu đãi sân bay/.test(sum), 'bảng giá không có dòng Ưu đãi sân bay');
    assertText(sum, /Tiền phòng 500\.000đ/, 'tiền phòng 500.000đ');
    const fee = vndNum(/Phí dịch vụ ([\d.]+)đ/.exec(sum)[1]);
    assert(vndNum(/Tổng tiền ([\d.]+)đ/.exec(sum)[1]) === 500000 + fee, `tổng tiền = 500.000đ + phí dịch vụ ${fee}đ`);
    await shot(page, 'no-benefit-summary', 'price-summary');
    await submitBooking(page, 'AT_HOTEL');
    const r = await bookingResult(page);
    assert(r.subsidy === null, 'kết quả không có dòng ưu đãi');
    assert(vndNum(r.total) === 500000 + fee, `kết quả: tổng tiền ${r.total}`);
    assertText(r.text, 'Tổng tiền', 'nhãn "Tổng tiền" (không phải "Khách thanh toán")');
    await shot(page, 'no-benefit-result');
  });

  await scenario('9b', 'Nhả ưu đãi: đơn Nam hết hạn giữ chỗ -> panel admin RELEASED -> Nam đặt lại được và thanh toán online (SePay mock)', async () => {
    assert(S9.code, 'có mã đơn S9a (chạy S9a trước hoặc đặt S9A_CODE / S9A_EXPIRES_ISO)');
    const wait = S9.expiresAt + 3000 - Date.now();
    if (wait > 0) { log(`chờ ${Math.ceil(wait / 1000)}s tới khi giữ chỗ hết hạn...`); await new Promise((r) => setTimeout(r, wait)); }
    const adm = await newPage();
    await staffLogin(adm, 'sysadmin@demo.airrest.vn');
    let a = await adminPanel(adm, S9.code);
    log(`trước đối soát: ${a.detail.slice(0, 160)}`);
    await shot(adm, 'admin-before-reconcile', 'booking-subsidy');
    await tab(adm, 'payments');
    await adm.getByTestId('reconcile').first().click();
    await adm.getByRole('dialog').getByRole('button', { name: 'Đối soát ngay' }).click();
    await adm.getByTestId('reconcile-result').waitFor({ timeout: 15000 });
    log(await adm.getByTestId('reconcile-result').innerText());
    await shot(adm, 'admin-reconcile');
    a = await adminPanel(adm, S9.code);
    assertText(a.detail, /Hết hạn|EXPIRED/, 'đơn chuyển sang Hết hạn');
    assertText(a.text, /Đã hoàn/, 'panel ưu đãi: trạng thái RELEASED ("Đã hoàn")');
    await shot(adm, 'admin-panel-released', 'booking-subsidy');
    // Nam đặt lại được, thanh toán online
    const page = await newPage();
    page.context().payMode = 'follow';
    await benefitFlow(page, { name: 's9b', room: 'Phòng Demo 500K', adults: 1, people: [P.nam] });
    const sum = await summaryText(page);
    assertText(sum, /Ưu đãi sân bay -299\.000đ/, 'Nam dùng lại được ưu đãi -299.000đ sau khi nhả');
    assertText(sum, /Khách thanh toán 201\.000đ/, 'khách thanh toán 201.000đ');
    await fillContact(page, P.nam.fullName);
    await submitBooking(page, 'SEPAY');
    await page.waitForURL('**/payment/result**', { timeout: 20000 });
    await page.getByRole('button', { name: 'Giả lập thanh toán thành công' }).waitFor({ timeout: 15000 });
    await shot(page, 'mock-sepay-result-page');
    await page.getByRole('button', { name: 'Giả lập thanh toán thành công' }).click();
    await page.waitForTimeout(2500);
    const body = norm(await page.locator('body').innerText());
    log(`sau giả lập: ${body.slice(0, 300)}`);
    assertText(body, /(thanh toán thành công|Đã được xác nhận|đã được xác nhận|Đã thanh toán)/i, 'thanh toán online mock thành công');
    await shot(page, 'mock-sepay-paid');
  });
}

async function main() {
  const candidates = [
    '/chromium-1248/chrome-linux64/chrome', '/chromium-1243/chrome-linux64/chrome', '/chromium-1234/chrome-linux64/chrome',
    '/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell', '/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell',
  ].map((s) => path.join(os.homedir(), '.cache/ms-playwright') + s);
  const executablePath = candidates.find((c) => fs.existsSync(c));
  if (!executablePath) throw new Error('Không tìm thấy Chromium trong ~/.cache/ms-playwright');
  browser = await chromium.launch({ executablePath, headless: true });
  try { await scenarios(); } finally { await browser.close(); }
  console.log('\n===== TỔNG KẾT =====');
  if (shimUsed) console.log('(Lưu ý: verify thành công được dựng bằng shim từ /bookings/quote vì API /subsidy/verify trả 500 - xem BUG)');
  for (const r of results) console.log(`S${r.n} ${r.status}  ${r.title}${r.notes.length ? `  -> ${r.notes.join('; ')}` : ''}\n     ảnh: ${r.shots.join(', ')}`);
  if (bugs.length) { console.log('\nBUG ghi nhận:'); for (const b of bugs) console.log(`- [S${b.scenario}] ${b.title}\n    ${b.detail || ''}`); }
  if (apiErrors.length) { console.log('\nLỗi API/console đã thấy (4xx/5xx):'); for (const e of [...new Set(apiErrors)].slice(0, 40)) console.log(`  ${e.slice(0, 300)}`); }
  process.exit(results.some((r) => r.status !== 'PASS') || bugs.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
