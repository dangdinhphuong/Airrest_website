// E2E Finance Phase 2 (công nợ). Chạy: node tests/e2e/finance-phase2.e2e.mjs  (cần stack local: web 5199, API 3100, DB mới).
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const EVID = join(ROOT, 'evidence', 'finance-phase2');
mkdirSync(EVID, { recursive: true });
const WEB = process.env.WEB || 'http://127.0.0.1:5199';
const API = `${WEB}/api/v1`;
const PW = 'Demo@2026!';
let HOTEL_ID; // suy ra từ dữ liệu seed (id khách sạn khác nhau theo từng DB)
const exe = [join(homedir(), '.cache/ms-playwright/chromium-1248/chrome-linux/chrome'), join(homedir(), '.cache/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell')].find(existsSync);

const envBugs = new Set(); const results = []; const bugs = []; let shot = 0; let cur = '';
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const fail = (m) => { throw new Error(m); };
const eq = (a, b, what) => { if (a !== b) fail(`${what}: mong đợi "${b}" nhưng thấy "${a}"`); };
const has = (t, s, what) => { if (!t.includes(s)) fail(`${what}: không thấy "${s}" trong "${t.slice(0, 300).replace(/\s+/g, ' ')}"`); };
const vnd = (n) => `${new Intl.NumberFormat('vi-VN').format(n)}đ`;
async function snap(page, name) { const f = `${String(++shot).padStart(2, '0')}-${name}.png`; await page.screenshot({ path: join(EVID, f), fullPage: true }); log('  screenshot', f); return f; }
async function step(id, name, page, fn) {
  cur = `${id} ${name}`; log(`>> ${cur}`);
  try { await fn(); results.push({ id, name, ok: true }); log(`   PASS`); }
  catch (e) { const f = page ? await snap(page, `FAIL-${id}-${name.replace(/\W+/g, '-').slice(0, 40)}`).catch(() => '') : ''; results.push({ id, name, ok: false, err: e.message, f }); log(`   FAIL: ${e.message}`); }
}

const browser = await chromium.launch({ executablePath: exe, headless: true });
const consoleErrors = [];
// BUG-1: components/hotel/index.jsx & admin/index.jsx dùng JSX (arrow `() => <FinanceDebts scope=.../>`) mà không import React -> "React is not defined".
// shim = chỉ phía test (không sửa source): chèn window.React cho 2 module đó để tiếp tục kiểm tra phần còn lại của UI. Mọi bước dùng shim được ghi rõ.
const reactUrl = ((await (await fetch(`${WEB}/src/components/admin/FinanceDebts.jsx`)).text()).match(/from "([^"]*\/deps\/react\.js\?v=[^"]+)"/) || [])[1];
if (!reactUrl) throw new Error("không tìm thấy URL react của Vite");
async function newUser(email, shim = false) {
  for (let i = 1; ; i++) { try { return await newUser1(email, shim); } catch (e) { log(`  login ${email} lần ${i} lỗi: ${e.message.split('\n')[0]}`); if (i >= 3) throw e; } }
}
async function newUser1(email, shim) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
  if (shim) await ctx.route(/\/src\/components\/(hotel|admin)\/index\.jsx/, async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, body: `import __R from "${reactUrl}";window.React=__R.__esModule?__R.default:__R;\n${await r.text()}` }); });
  // BUG-ENV: payUrl SePay mock trỏ http://localhost:5174 (hệ thống thật, KHÔNG được chạm) -> chặn và chuyển sang web thử.
  await ctx.route(/^https?:\/\/(localhost|127\.0\.0\.1):5174\//, (route) => { const u = new URL(route.request().url()); envBugs.add(u.toString().slice(0, 120)); return route.fulfill({ status: 302, headers: { location: `${WEB}${u.pathname}${u.search}` } }); });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`[${email || 'guest'}] ${m.text()}`); });
  page.on('response', async (r) => { if (r.url().includes('/api/v1') && r.status() >= 500) consoleErrors.push(`[${email || 'guest'}] HTTP ${r.status()} ${r.url()}`); });
  if (email) await login(page, email);
  return page;
}
async function login(page, email) {
  await page.goto(`${WEB}/dang-nhap`);
  await page.getByRole('button', { name: 'Nhân sự' }).click({ timeout: 60000 });
  await page.getByTestId('staff-email').fill(email);
  await page.locator('#s-pw').fill(PW);
  await page.getByTestId('staff-submit').click();
  await page.getByTestId('partner-sidebar').waitFor({ timeout: 25000 });
}
const tab = async (page, id) => { await page.getByTestId('partner-sidebar').getByTestId(`tab-${id}`).click(); await page.getByTestId('fin-debts').waitFor(); await page.getByTestId('fin-summary').waitFor(); await settle(page); };
const choose = async (page, label, text) => { await page.getByLabel(label, { exact: true }).click(); await page.getByRole('option', { name: text, exact: true }).click(); await page.waitForTimeout(700); };
const settle = (page) => page.waitForTimeout(900);
// Đọc bảng: mỗi hàng -> mảng text các ô
const table = (page, sel) => page.$$eval(`${sel} [data-testid]`, () => []).then(() => page.$$eval(sel, (trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.innerText.trim().replace(/\s+/g, ' '))))); 
const debtRows = (page) => table(page, '[data-testid="fin-debts"] tr[data-testid="fin-row"]');
const summaryText = (page) => page.getByTestId('fin-summary').innerText().then((t) => t.replace(/\s+/g, ' '));
const cardText = async (page, title) => (await page.locator('[data-testid="fin-summary"] section', { hasText: title }).first().innerText()).replace(/\s+/g, ' ');
const applyFilter = async (page) => { await page.locator('[data-testid="fin-debts"] button[type=submit]').click(); await settle(page); };
async function api(path, token, opt = {}) { const r = await fetch(`${API}${path}`, { ...opt, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) } }); return r.json(); }
const apiLogin = async (email) => (await api('/auth/login', null, { method: 'POST', body: JSON.stringify({ email, password: PW }) })).token;

// Dữ liệu tham chiếu (chỉ để ánh xạ mã -> tên khách; số tiền kiểm tra trên màn hình)
const adminTok = await apiLogin('finance.admin@demo.airrest.vn');
const allBks = (await api('/admin/bookings?limit=100', adminTok)).items;
HOTEL_ID = allBks.find((b) => String(b.guest?.fullName ?? '').startsWith('Demo '))?.hotelId;
const bks = allBks.filter((b) => b.hotelId === HOTEL_ID);
const code = {}; for (const b of bks) code[b.guest.fullName] = b.code;
log('mã đơn seed:', JSON.stringify(code));
for (const n of ['Demo Online A', 'Demo Online B', 'Demo Trực Tiếp C', 'Demo Trực Tiếp D', 'Demo Online Không Ưu Đãi', 'Demo Hủy Đơn', 'Demo Gia Đình']) if (!code[n]) { console.error('thiếu seed', n); process.exit(2); }
const byCode = (rows, c) => rows.filter((r) => r[0] === c);
const FAMILY = code['Demo Gia Đình'];
const REF = `E2E-REJECT-${Date.now()}`;

// ============ A. Admin ============
const admin = await newUser('finance.admin@demo.airrest.vn');
let sumBeforeD;
await step('A1', 'tab Công nợ & dòng tiền + thẻ tổng hợp khớp danh sách', admin, async () => {
  await tab(admin, 'financeDebts');
  has(await admin.locator('h1,h2').first().innerText(), 'Công nợ & dòng tiền', 'tiêu đề');
  await snap(admin, 'A-admin-finance-overview');
  const all = await debtRows(admin); const rows = all.filter((r) => Object.values(code).includes(r[0]));
  const num = (s) => Number(s.replace(/[^\d]/g, ''));
  // cột: 0 mã,1 KS,2 loại,3 đối tác,4 trạng thái,5 dự kiến,6 chính thức,7 nguồn tiền,8 đã thu/chi,9 còn lại,10 đủ ĐK
  const sumAll = (dir, col, st) => all.filter((r) => r[2] === dir && (!st || r[4] === st)).reduce((a, r) => a + num(r[col]), 0);
  const sum = (dir, col, st) => rows.filter((r) => r[2] === dir && (!st || r[4] === st)).reduce((a, r) => a + num(r[col]), 0);
  const s = await summaryText(admin);
  const ar = await cardText(admin, 'Phải thu sân bay'); const ap = await cardText(admin, 'Phải trả khách sạn');
  // đối chiếu thẻ với danh sách (các đơn seed; nếu agent khác tạo đơn thì dùng >=)
  const expAP = sum('Phải trả', 5, 'Dự kiến'), recAP = sum('Phải trả', 6, 'Chính thức');
  const expAR = sum('Phải thu', 5, 'Dự kiến'), recAR = sum('Phải thu', 6, 'Chính thức');
  log('  tổng từ danh sách:', { expAP, recAP, expAR, recAR });
  const fromCard = (t, lbl) => { const m = t.match(new RegExp(`${lbl} ([\\d.]+)đ`)); return m ? num(m[1]) : NaN; };
  eq(fromCard(ap, 'Dự kiến'), sumAll('Phải trả', 5, 'Dự kiến'), 'AP Dự kiến (thẻ vs toàn bộ danh sách)');
  eq(fromCard(ap, 'Chính thức'), sumAll('Phải trả', 6, 'Chính thức'), 'AP Chính thức');
  eq(fromCard(ar, 'Dự kiến'), sumAll('Phải thu', 5, 'Dự kiến'), 'AR Dự kiến');
  eq(fromCard(ar, 'Chính thức'), sumAll('Phải thu', 6, 'Chính thức'), 'AR Chính thức');
  eq(recAP, 1399000, 'AP chính thức = 500+200+299+400');
  eq(recAR, 798000, 'AR chính thức = 299+200+299');
  eq(sum('Phải trả', 7, 'Chính thức'), 601000, 'seed: nguồn tiền đã xác minh = 201k + 400k');
  eq(sum('Phải trả', 10, 'Chính thức'), 400000, 'seed: đủ điều kiện chi trả = 400k');
  eq(fromCard(ap, 'Nguồn tiền đã xác minh'), sumAll('Phải trả', 7, 'Chính thức') + sumAll('Phải trả', 7, 'Dự kiến'), 'thẻ nguồn tiền đã xác minh = tổng cột danh sách');
  eq(fromCard(ap, 'Đủ điều kiện chi trả'), sumAll('Phải trả', 10), 'thẻ đủ điều kiện chi trả = tổng cột danh sách');
  const cf = await cardText(admin, 'Tiền khách');
  log('  Tiền khách:', cf);
  const held = fromCard(cf, 'Tiền đang giữ');
  if (held !== 601000) log(`  LƯU Ý: "Tiền đang giữ" = ${vnd(held)} (kỳ vọng seed 601.000đ; chênh có thể do đơn của agent Phase 1/đơn e2e đang giữ tiền)`);
  const dc = await cardText(admin, 'Thu tiền trực tiếp');
  log('  Thu trực tiếp:', dc);
  sumBeforeD = dc;
  has(await admin.getByTestId('fin-note').innerText(), 'không phải công nợ của AIRREST', 'ghi chú giải thích thu trực tiếp');
});
await step('A2', 'lọc theo loại / trạng thái / mã đơn', admin, async () => {
  await choose(admin, 'Loại công nợ', 'Phải trả'); await applyFilter(admin);
  let rows = await debtRows(admin); if (!rows.length || rows.some((r) => r[2] !== 'Phải trả')) fail('lọc Phải trả sai');
  await snap(admin, 'A-filter-payable');
  await choose(admin, 'Loại công nợ', 'Tất cả loại'); await choose(admin, 'Trạng thái', 'Đã hủy'); await applyFilter(admin);
  rows = await debtRows(admin); if (!rows.length || rows.some((r) => r[4] !== 'Đã hủy')) fail('lọc Đã hủy sai');
  if (!rows.every((r) => r[0] === code['Demo Hủy Đơn']) && rows.some((r) => !Object.values(code).includes(r[0]) === false && r[0] !== code['Demo Hủy Đơn'])) fail('lọc Đã hủy lẫn đơn khác');
  await choose(admin, 'Trạng thái', 'Mọi trạng thái'); await admin.getByTestId('fin-q').fill(FAMILY); await applyFilter(admin);
  rows = await debtRows(admin); eq(rows.length, 2, 'lọc theo mã Gia Đình: 2 dòng (AP+AR)'); if (rows.some((r) => r[0] !== FAMILY)) fail('mã không khớp');
  await snap(admin, 'A-filter-code-family');
  await admin.getByTestId('fin-q').fill(''); await applyFilter(admin);
});
const openTrace = async (page, c) => { await page.locator('[data-testid="fin-debts"] [data-testid="fin-trace"]', { hasText: c }).first().click(); await page.getByTestId('fin-trace-modal').waitFor(); await page.getByTestId('fin-trace-modal').getByText('Chi trả:').waitFor(); await settle(page); return (await page.getByTestId('fin-trace-modal').innerText()).replace(/\s+/g, ' '); };
const closeModal = async (page) => { await page.keyboard.press('Escape'); await page.getByTestId('fin-trace-modal').waitFor({ state: 'detached' }).catch(() => {}); };
await step('A3', 'trace Demo Online A: Booking→Payment→Subsidy→Debts', admin, async () => {
  await admin.getByTestId('fin-q').fill(code['Demo Online A']); await applyFilter(admin);
  const t = await openTrace(admin, code['Demo Online A']);
  await snap(admin, 'A-trace-online-A');
  has(t, code['Demo Online A'], 'mã đơn'); has(t, 'SEPAY', 'phương thức'); has(t, '201.000đ', 'Payment 201.000đ'); has(t, 'SUCCEEDED', 'Payment SUCCEEDED');
  has(t, '299.000đ', 'Subsidy 299.000đ'); has(t, '500.000đ', 'AP 500.000đ');
  const d = await admin.getByTestId('fin-trace-modal').locator('table').last().innerText().catch(() => '');
  const dbt = await admin.getByTestId('fin-trace-modal').evaluate((m) => [...m.querySelectorAll('h4')].find((h) => h.textContent === 'Debt').parentElement.innerText.replace(/\s+/g, ' '));
  has(dbt, 'Phải trả', 'dòng AP'); has(dbt, 'Phải thu', 'dòng AR'); has(dbt, 'Chính thức', 'trạng thái'); has(dbt, '201.000đ', 'nguồn tiền 201.000đ');
  has(t, 'Chi trả: giai đoạn sau', 'placeholder chi trả');
  await closeModal(admin);
});
await step('A4', 'trace Demo Trực Tiếp C: tóm tắt thu trực tiếp + chỉ AP 299k', admin, async () => {
  await admin.getByTestId('fin-q').fill(code['Demo Trực Tiếp C']); await applyFilter(admin);
  const t = await openTrace(admin, code['Demo Trực Tiếp C']);
  await snap(admin, 'A-trace-direct-C');
  has(t, 'Phải thu 201.000đ', 'due 201.000'); has(t, 'Đã xác minh 100.000đ', 'verified 100.000'); has(t, 'Còn lại 101.000đ', 'outstanding 101.000');
  const dbt = await admin.getByTestId('fin-trace-modal').evaluate((m) => [...m.querySelectorAll('h4')].find((h) => h.textContent === 'Debt').parentElement.innerText.replace(/\s+/g, ' '));
  has(dbt, '299.000đ', 'AP 299.000đ'); has(dbt, 'không phải công nợ của AIRREST', 'ghi chú giải thích');
  if (dbt.includes('500.000đ') || dbt.includes('201.000đ Chính thức')) fail('AP lẫn 500k');
  has(t, 'Chi trả: giai đoạn sau', 'placeholder');
  await closeModal(admin);
  await admin.getByTestId('fin-q').fill(''); await applyFilter(admin);
});

// ============ B1. Admin xác minh Demo Trực Tiếp D ============
const colRows = (page) => table(page, '[data-testid="fin-collections"] tr[data-testid="dc-row"]');
await step('B1', 'admin xác minh khoản thu 201.000đ của Demo Trực Tiếp D', admin, async () => {
  const D = code['Demo Trực Tiếp D'];
  let rows = await colRows(admin); const mine = rows.filter((r) => r[0] === D);
  eq(mine.length, 1, 'có 1 khoản chờ xác minh của D'); has(mine[0][2], '201.000đ', 'số tiền báo');
  await snap(admin, 'B-collections-pending');
  await admin.locator('tr[data-testid="dc-row"]', { hasText: D }).getByTestId('dc-verify').click();
  const dlg = admin.getByTestId('dc-dlg'); await dlg.waitFor(); has(await dlg.innerText(), '201.000đ', 'dialog số tiền');
  await snap(admin, 'B-verify-dialog');
  await admin.getByTestId('dc-dlg-confirm').click(); await dlg.waitFor({ state: 'detached' }); await settle(admin);
  rows = await colRows(admin); if (rows.some((r) => r[0] === D)) fail('D vẫn còn trong danh sách chờ xác minh');
  await snap(admin, 'B-after-verify');
  await admin.reload(); await tab(admin, 'financeDebts');
  rows = await colRows(admin); if (rows.some((r) => r[0] === D)) fail('sau reload D vẫn chờ xác minh');
  const dc = await cardText(admin, 'Thu tiền trực tiếp'); log('  Thu trực tiếp sau:', dc, '| trước:', sumBeforeD);
  const g = (t, l) => Number(t.match(new RegExp(`${l} ([\\d.]+)đ`))[1].replace(/\./g, ''));
  eq(g(dc, 'Đã xác minh') - g(sumBeforeD, 'Đã xác minh'), 201000, 'Đã xác minh tăng 201.000đ');
  await snap(admin, 'B-after-reload');
  await choose(admin, 'Trạng thái thu trực tiếp', 'Đã xác minh');
  rows = await colRows(admin); if (!rows.some((r) => r[0] === D && r[3].includes('Đã xác minh') === false && false)) {/* no-op */}
  if (!rows.some((r) => r[0] === D)) fail('D không xuất hiện trong lọc Đã xác minh');
  await snap(admin, 'B-verified-list');
  await choose(admin, 'Trạng thái thu trực tiếp', 'Chờ xác minh');
});

// ============ C. Hotel finance ============
const bugPage = async (email, tabId, name) => step('BUG1', name, null, async () => {
  const pg = await newUser(email); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.getByTestId('partner-sidebar').getByTestId(`tab-${tabId}`).click(); await pg.waitForTimeout(2500);
  await snap(pg, `BUG1-blank-${tabId}`);
  const vis = await pg.getByTestId('fin-debts').count();
  await pg.context().close();
  if (!vis) { bugs.push(`BUG-1: bấm tab ${tabId} (${email}) -> màn hình trắng, pageerror "${errs[0]}" (hotel/index.jsx, admin/index.jsx thiếu import React cho wrapper () => <FinanceDebts scope=.../>)`); fail(`tab ${tabId} trắng trang: ${errs[0] || 'không có fin-debts'}`); }
});
await bugPage('finance.hotel@demo.airrest.vn', 'financeDebts', 'tab Công nợ của hotel mở được (không shim)');
await bugPage('payer.policy@demo.airrest.vn', 'payerReceivables', 'tab Công nợ subsidy của payer mở được (không shim)');
log('!! từ đây dùng shim React phía test cho hotel/payer (xem BUG-1)');
const hotel = await newUser('finance.hotel@demo.airrest.vn', true);
let reportedOk = false; let outAfterC2 = 0;
await step('C1', 'hotel chỉ thấy công nợ phải trả của đơn mình', hotel, async () => {
  await tab(hotel, 'financeDebts');
  has(await hotel.locator('h1,h2').first().innerText(), 'Công nợ AIRREST phải trả', 'tiêu đề');
  const rows = await debtRows(hotel);
  if (!rows.length) fail('không có dòng công nợ');
  const body = await hotel.locator('body').innerText();
  if (rows.some((r) => r.join(' ').includes('Phải thu'))) fail('hotel thấy dòng phải thu');
  if (body.includes('Phải thu sân bay')) fail('hotel thấy thẻ phải thu');
  const fam = rows.find((r) => r[0] === FAMILY); if (!fam) fail('thiếu Gia Đình');
  log('  hàng Gia Đình:', fam.join(' | '));
  const onl = rows.find((r) => r[0] === code['Demo Online A']); has(onl.join(' '), '500.000đ', 'Online A AP 500k'); has(onl.join(' '), '201.000đ', 'funding 201k');
  const kn = rows.find((r) => r[0] === code['Demo Online Không Ưu Đãi']); has(kn.join(' '), '400.000đ', 'không ưu đãi 400k');
  await snap(hotel, 'C-hotel-payables');
  log('  số dòng', rows.length);
});
await step('C2', 'hotel báo thu trực tiếp 100.000đ cho Demo Gia Đình', hotel, async () => {
  const form = hotel.getByTestId('fin-report');
  if (!(await form.count())) fail('không có form báo thu (finance.hotel không có booking:checkin?)');
  await hotel.getByTestId('rp-code').fill(FAMILY); await hotel.getByTestId('rp-search').click();
  await hotel.getByTestId('rp-select').waitFor(); await choose(hotel, 'Chọn đơn', FAMILY);
  await hotel.getByTestId('rp-summary').waitFor();
  const s0 = (await hotel.getByTestId('rp-summary').innerText()); log('  summary trước:', s0);
  has(s0, 'Phải thu trực tiếp 452.000đ', 'due 452.000'); const out0 = Number(s0.match(/Còn lại ([\d.]+)đ/)[1].replace(/\./g, '')); const rep0 = Number(s0.match(/Đã báo ([\d.]+)đ/)[1].replace(/\./g, ''));
  eq(out0 + rep0, 452000, 'còn lại + đã báo = phải thu (trước)'); outAfterC2 = out0 - 100000;
  await snap(hotel, 'C-report-form-before');
  await hotel.getByTestId('rp-amount').fill('100000');
  await form.getByLabel('Tham chiếu').fill(REF); await form.getByLabel('Ghi chú').fill('báo thu e2e');
  await hotel.getByTestId('rp-submit').click();
  await hotel.waitForFunction((n) => document.querySelector('[data-testid=rp-summary]')?.innerText.includes(n), `Còn lại ${new Intl.NumberFormat('vi-VN').format(outAfterC2)}đ`, { timeout: 15000 });
  await settle(hotel);
  if (!(await form.getByText('Đã gửi báo thu').count())) bugs.push('BUG-2 (nhẹ): sau khi gửi báo thu thành công, thông báo "Đã gửi báo thu, chờ AIRREST xác minh." biến mất ngay (ReportForm.submit gọi setMsg(ok) rồi await pick(sel) -> pick() gọi setMsg(null)); người dùng chỉ thấy số liệu đổi, không có xác nhận.');
  const s1 = await hotel.getByTestId('rp-summary').innerText(); log('  summary sau:', s1);
  has(s1, `Còn lại ${vnd(outAfterC2)}`, 'outstanding sau báo 100k giảm đúng 100.000đ');
  await snap(hotel, 'C-report-submitted');
  const rows = await table(hotel, '[data-testid="fin-collections"] tr[data-testid="dc-row"]');
  const mine = rows.filter((r) => r[0] === FAMILY && r.join(' ').includes(REF)); if (!mine.length) fail('Không thấy khoản báo trong danh sách thu trực tiếp (trạng thái REPORTED)');
  has(mine[0].join(' '), 'Chờ xác minh', 'trạng thái REPORTED'); has(mine[0].join(' '), '100.000đ', '100k');
  reportedOk = true;
});
await step('C3', 'báo vượt phần còn lại -> thông báo vượt, không đổi', hotel, async () => {
  await hotel.getByTestId('rp-amount').fill('500000'); await hotel.getByTestId('rp-submit').click();
  await hotel.getByTestId('fin-report').locator('[role=alert], .notice, [class*=notice]').first().waitFor({ timeout: 8000 }).catch(() => {});
  await settle(hotel);
  const t = await hotel.getByTestId('fin-report').innerText();
  has(t, 'Số tiền vượt phần khách phải trả trực tiếp', 'thông báo vượt');
  await snap(hotel, 'C-report-exceeds');
  const s = await hotel.getByTestId('rp-summary').innerText(); has(s, `Còn lại ${vnd(outAfterC2)}`, 'không đổi sau báo vượt');
  const rows = (await table(hotel, '[data-testid="fin-collections"] tr[data-testid="dc-row"]')).filter((r) => r.join(' ').includes(REF));
  eq(rows.length, 1, 'vẫn chỉ 1 khoản báo e2e của Gia Đình (báo vượt không tạo thêm)');
});
await step('C4', 'letan.demo không thấy tab công nợ', null, async () => {
  const lt = await newUser('letan.demo@demo.airrest.vn');
  const sb = lt.getByTestId('partner-sidebar'); await lt.waitForTimeout(800);
  const n = await sb.getByTestId('tab-financeDebts').count();
  await snap(lt, 'C-letan-sidebar');
  eq(n, 0, 'tab-financeDebts hiển thị cho lễ tân');
  const tabs = await sb.locator('[data-testid^="tab-"]').evaluateAll((els) => els.map((e) => e.dataset.testid)); log('  tabs lễ tân:', tabs.join(','));
  await lt.context().close();
});

// ============ B2. reject flow ============
await step('B2', 'admin từ chối báo thu mới (cần lý do)', admin, async () => {
  if (!reportedOk) fail('không có báo thu mới từ scenario C để từ chối');
  await admin.reload(); await tab(admin, 'financeDebts');
  const row = admin.locator('tr[data-testid="dc-row"]', { hasText: REF });
  await row.waitFor(); await snap(admin, 'B-reject-pending');
  await row.getByTestId('dc-reject').click();
  const dlg = admin.getByTestId('dc-dlg'); await dlg.waitFor();
  await admin.getByTestId('dc-dlg-confirm').click(); await settle(admin);
  has(await dlg.innerText(), 'ít nhất 3 ký tự', 'validate lý do bắt buộc'); await snap(admin, 'B-reject-needs-reason');
  await admin.getByTestId('dc-dlg-reason').fill('Sai số tiền, không khớp biên lai'); await admin.getByTestId('dc-dlg-confirm').click();
  await dlg.waitFor({ state: 'detached' }); await settle(admin);
  if ((await admin.locator('tr[data-testid="dc-row"]', { hasText: REF }).count()) !== 0) fail('khoản vẫn nằm trong chờ xác minh');
  await choose(admin, 'Trạng thái thu trực tiếp', 'Đã từ chối');
  const r = (await colRows(admin)).filter((x) => x.join(' ').includes(REF)); if (!r.length) fail('không thấy trong lọc Đã từ chối');
  has(r[0].join(' '), 'Đã từ chối', 'trạng thái'); has(r[0].join(' '), 'Sai số tiền', 'ghi chú từ chối');
  await snap(admin, 'B-rejected-list');
  await choose(admin, 'Trạng thái thu trực tiếp', 'Chờ xác minh');
});

// ============ D. Payer ============
for (const [who, email] of [['policy', 'payer.policy@demo.airrest.vn'], ['han', 'payer.han@demo.airrest.vn']]) {
  const payer = await newUser(email, true);
  await step(`D-${who}`, `payer ${who}: công nợ subsidy chỉ xem`, payer, async () => {
    await payer.getByTestId('partner-sidebar').getByTestId('tab-payerReceivables').click();
    await payer.getByTestId('fin-debts').waitFor(); await settle(payer);
    has(await payer.locator('h1,h2').first().innerText(), 'Công nợ subsidy phải trả', 'tiêu đề');
    const rows = await debtRows(payer); const body = await payer.locator('body').innerText();
    if (!rows.length) fail('không có dòng');
    log('  dòng:', rows.map((r) => r.join('|')).join('\n        '));
    if (rows.some((r) => r.join(' ').includes('Phải trả'))) fail('payer thấy dòng phải trả');
    if (body.includes('Phải trả khách sạn') && (await payer.getByTestId('fin-summary').innerText()).includes('Phải trả khách sạn')) fail('payer thấy thẻ phải trả khách sạn');
    if (await payer.getByTestId('fin-trace').count()) fail('payer có nút trace (thông tin nội bộ KS)');
    if (await payer.getByTestId('fin-collections').count()) fail('payer thấy khối thu trực tiếp');
    if (await payer.getByText('Nguồn tiền đã xác minh').count()) fail('payer thấy "nguồn tiền đã xác minh"');
    const want = { [code['Demo Online A']]: [299000, 'Chính thức'], [code['Demo Online B']]: [200000, 'Chính thức'], [code['Demo Trực Tiếp D']]: [299000, 'Chính thức'], [code['Demo Trực Tiếp C']]: [299000, 'Dự kiến'], [FAMILY]: [748000, 'Dự kiến'], [code['Demo Hủy Đơn']]: [299000, 'Đã hủy'] };
    for (const [c, [amt, st]] of Object.entries(want)) {
      const r = rows.find((x) => x[0] === c); if (!r) fail(`thiếu đơn ${c}`);
      has(r.join(' '), vnd(amt), `số tiền ${c}`); has(r[4], st, `trạng thái ${c}`);
    }
    if (rows.some((r) => r[0] === code['Demo Online Không Ưu Đãi'])) fail('đơn không ưu đãi xuất hiện ở payer');
    const card = await payer.getByTestId('fin-summary').innerText(); log('  thẻ:', card.replace(/\s+/g, ' '));
    await snap(payer, `D-payer-${who}`);
  });
  await payer.context().close();
}

// ============ E. Online end-to-end ============
let bookCode = '';
const guest = await newUser(null);
await step('E1', 'khách đặt Phòng Demo 400K online (SePay mock) và thanh toán giả lập', guest, async () => {
  const d = new Date(Date.now() + (25 + Math.floor(Math.random() * 20)) * 86400000); const iso = (x) => new Date(x.getTime()).toISOString().slice(0, 10);
  await guest.goto(`${WEB}/khach-san/${HOTEL_ID}`);
  await guest.locator('input[aria-label="Ngày nhận phòng"]').fill(iso(d)); await guest.locator('input[aria-label="Ngày trả phòng"]').fill(iso(new Date(d.getTime() + 86400000)));
  const row = guest.locator('[data-testid="detail-room"]', { hasText: 'Phòng Demo 400K' });
  await row.locator('[data-testid="room-qty"]').first().selectOption('1');
  await guest.locator('[data-testid="room-summary"] button').click();
  await guest.locator('[role="dialog"]').waitFor();
  await guest.locator('input[name="passengerName"]').fill('Khách E2E Online 400K'); await guest.locator('input[name="phone"]').fill('0912345678'); await guest.locator('input[name="email"]').fill('e2e.guest@example.com');
  await guest.locator('input[name="paymentMethod"][value="SEPAY"]').check();
  await snap(guest, 'E-booking-form-sepay');
  await guest.locator('[role="dialog"] form button:not([type="button"])').click();
  await guest.waitForURL(/mock=1|thanh-toan|payment/, { timeout: 20000 }).catch(() => {});
  await guest.getByRole('button', { name: 'Giả lập thanh toán thành công' }).waitFor({ timeout: 25000 });
  await snap(guest, 'E-mock-payment-page');
  bookCode = (await guest.locator('strong').filter({ hasText: /^AR-/ }).first().innerText()).trim();
  await guest.getByRole('button', { name: 'Giả lập thanh toán thành công' }).click();
  await guest.getByText('Đặt phòng thành công').waitFor({ timeout: 25000 });
  await snap(guest, 'E-payment-success');
  log('  mã đơn mới', bookCode);
});
await guest.context().close();
const adminState = async (c) => { await admin.reload(); await tab(admin, 'financeDebts'); await admin.getByTestId('fin-q').fill(c); await applyFilter(admin); await admin.waitForFunction((c) => { const r = [...document.querySelectorAll('[data-testid=fin-debts] tr[data-testid=fin-row] td:first-child')]; return r.length > 0 && r.every((x) => x.innerText.trim() === c); }, c, { timeout: 15000 }).catch(() => {}); return debtRows(admin); };
await step('E2', 'admin: sau thanh toán -> công nợ EXPECTED, funding 400k chưa chính thức', admin, async () => {
  const rows = await adminState(bookCode); const ap = rows.find((r) => r[2] === 'Phải trả');
  if (!ap) fail('chưa có dòng công nợ phải trả sau thanh toán'); log('  AP:', ap.join('|'));
  has(ap[4], 'Dự kiến', 'trạng thái'); has(ap[5], '400.000đ', 'dự kiến 400k'); has(ap[6], '0đ', 'chính thức 0'); has(ap[10], '0đ', 'đủ ĐK 0 khi chưa chính thức');
  await snap(admin, 'E-admin-expected-after-payment');
});
const hs = await newUser('letan.demo@demo.airrest.vn');
await step('E3', 'lễ tân check-in', hs, async () => {
  await hs.getByTestId('partner-sidebar').getByTestId('tab-bookings').click();
  await hs.getByTestId('bk-code').fill(bookCode); await hs.getByTestId('f-apply').click(); await settle(hs);
  await hs.waitForFunction(() => document.querySelectorAll('tr[data-testid=bk-row]').length === 1, null, { timeout: 15000 }); const row = hs.locator('tr[data-testid="bk-row"]', { hasText: bookCode }); await row.waitFor();
  if (await row.getByTestId('bk-confirm').count()) { await row.getByTestId('bk-confirm').click(); await hs.getByTestId('bk-confirm-dlg-confirm').click(); await settle(hs); await snap(hs, 'E-hotel-confirmed'); }
  await snap(hs, 'E-hotel-booking-row');
  await row.getByTestId('bk-checkin').click(); await hs.getByTestId('bk-checkin-dlg-confirm').click(); await settle(hs);
  await hs.getByTestId('bk-checkout').waitFor({ timeout: 10000 });
  await snap(hs, 'E-hotel-checked-in');
});
await step('E4', 'admin: CHECKED_IN vẫn Dự kiến', admin, async () => {
  const rows = await adminState(bookCode); const ap = rows.find((r) => r[2] === 'Phải trả'); log('  AP:', ap?.join('|'));
  has(ap[4], 'Dự kiến', 'vẫn dự kiến khi đang ở'); has(ap[10], '0đ', 'đủ ĐK 0');
  await snap(admin, 'E-admin-still-expected-checked-in');
});
await step('E5', 'lễ tân check-out', hs, async () => {
  const row = hs.locator('tr[data-testid="bk-row"]', { hasText: bookCode });
  await row.getByTestId('bk-checkout').click(); await hs.getByTestId('bk-checkout-dlg-confirm').click(); await settle(hs);
  await snap(hs, 'E-hotel-checked-out');
});
await hs.context().close();
await step('E6', 'admin: sau check-out -> Chính thức, funding 400k, đủ ĐK 400k (chờ sweep tới ~60s)', admin, async () => {
  let ap; const t0 = Date.now();
  for (;;) {
    const rows = await adminState(bookCode); ap = rows.find((r) => r[2] === 'Phải trả'); log('  AP:', ap?.join('|'));
    if (ap && ap[4].includes('Chính thức') && ap[10].includes('400.000đ')) break;
    if (Date.now() - t0 > 60000) break;
    await admin.waitForTimeout(10000);
  }
  log(`  chờ ${Math.round((Date.now() - t0) / 1000)}s`);
  await snap(admin, 'E-admin-confirmed-eligible');
  has(ap[4], 'Chính thức', 'trạng thái'); has(ap[6], '400.000đ', 'chính thức 400k'); has(ap[7], '400.000đ', 'funding 400k'); has(ap[10], '400.000đ', 'đủ điều kiện 400k');
  const t = await openTrace(admin, bookCode); has(t, '400.000đ', 'trace'); await snap(admin, 'E-admin-trace-new-booking'); await closeModal(admin);
});

// ============ F. Hủy ============
await step('F1', 'Demo Hủy Đơn: công nợ ĐÃ HỦY', admin, async () => {
  const rows = await adminState(code['Demo Hủy Đơn']); eq(rows.length, 2, '2 dòng'); if (rows.some((r) => r[4] !== 'Đã hủy')) fail('có dòng không phải Đã hủy');
  if (rows.some((r) => r[6] !== '0đ' || r[9] !== '0đ')) fail('Đã hủy nhưng còn số chính thức/còn lại');
  await snap(admin, 'F-cancelled-debts');
});

await browser.close();
console.log('\n===== KẾT QUẢ =====');
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.id}  ${r.name}${r.ok ? '' : `\n      -> ${r.err}${r.f ? `  [${r.f}]` : ''}`}`);
if (envBugs.size) console.log('\nBUG-ENV: payUrl mock trỏ localhost:5174 (đã chặn):', [...envBugs].join(' ; '));
if (bugs.length) console.log('\nGHI CHÚ/BUG:\n- ' + bugs.join('\n- '));
if (consoleErrors.length) console.log(`\nLỗi console/HTTP 5xx (${consoleErrors.length}):\n` + [...new Set(consoleErrors)].slice(0, 20).join('\n'));
process.exit(results.some((r) => !r.ok) ? 1 : 0);
