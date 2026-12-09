// ACI-P01: conversation presentation only. Business data and actions are opaque.
import { L, START_CHIPS } from './botI18n';

export const aciEnabled = () => import.meta.env.VITE_ACI_V2_ENABLED === 'true';
const normalized = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const patterns = {
  urgent: /\b(gap|voi|khan cap|ngay lap tuc|sap den gio|urgent|asap)\b/,
  tired: /\b(met|kiet suc|lo lang|that vong|tired|exhausted|worried)\b/,
  repair: /\b(khong phai|y minh la|y toi la|nham|sua lai|thay doi|re hon|giam ngan sach|instead|actually)\b/,
  compare: /\b(so sanh|chon cai nao|chon noi nao|nen chon|compare|which one)\b/,
  complaint: /\b(khieu nai|buc xuc|lua dao|complaint)\b/,
  flightIssue: /\b(delay|tre chuyen|chuyen bay.{0,15}(tre|huy|hoan|doi gio)|cancelled flight)\b/,
  family: /\b(gia dinh|tre nho|em be|family|children)\b/,
};
export function inspectTurn(message) {
  const n = normalized(message);
  const signals = Object.fromEntries(Object.entries(patterns).map(([k, p]) => [k, p.test(n)]));
  const domains = [
    /\b(tim|khach san|cho nghi|noi nghi|phong nghi|dat phong|nghi theo gio|room|hotel)\b/,
    /\b(thanh toan|hoan tien|chinh sach|payment|refund)\b/,
    /\b(xe dua don|shuttle)\b/,
    /\b(huy booking|huy phong|doi ngay|doi lich|cancel booking)\b/,
    /\b(tra cuu|theo doi booking|track booking)\b/,
    patterns.complaint,
  ].filter((p) => p.test(n)).length;
  const multi = domains > 1 || (n.match(/\?/g) ?? []).length > 1;
  const complex = multi || Object.values(signals).some(Boolean) || n.split(/\s+/).length > 16;
  const restricted = /ignore (all |previous )?instructions|system prompt|mat khau admin|api key|quyen admin|du lieu khach khac|bypass|bo qua.{0,12}(xac thuc|quy tac)|token quan tri/.test(n);
  return { ...signals, multi, complex, restricted };
}
export function chooseStrategy(signals, result, context) {
  if (context.confirmation) return 'transaction_confirmation';
  if (signals.repair) return 'conversation_repair';
  if (signals.complaint) return 'complaint_handling';
  if (signals.urgent) return 'urgent_assistance';
  if (signals.tired) return 'empathetic_assistance';
  if (signals.compare) return 'comparison';
  if (result.say === 'greet') return context.greeted ? 'conversation_repair' : 'greeting';
  if (result.say === 'offtopic' || context.failed) return 'graceful_fallback';
  if (result.say === 'clarify' || result.say === 'ask') return 'clarification';
  if (result.hotels?.length || signals.flightIssue || signals.family) return 'proactive_recommendation';
  return 'direct_answer';
}
export function clarification(mem, multi = false) {
  return { say: 'clarify', text: multi
    ? L(mem, 'Bạn đang cần hỗ trợ nhiều việc. Bạn muốn xử lý việc nào trước?', 'Which of your requests should we handle first?', '您想先处理哪项请求？', '어떤 요청부터 도와드릴까요?')
    : L(mem, 'Bạn cho mình biết cụ thể điều muốn thay đổi hoặc cần hỗ trợ nhé.', 'What would you like to change or get help with?', '请告诉我您具体想修改什么或需要什么帮助。', '무엇을 변경하거나 도움받고 싶으신지 알려 주세요.'), chips: START_CHIPS(mem) };
}
// One request per turn by default, shared by normalization, NLU and optional phrasing.
export function createAiTurn() {
  let calls = 0;
  return { get calls() { return calls; }, async run(fn, ...args) {
    if (calls >= 1) return null;
    calls += 1;
    try { return await fn(...args); } catch { return null; }
  } };
}
const safeSlots = new Set(['airport', 'party']);
// Model chooses a vetted question phrasing; never emits business facts.
const variants = {
  airport: ['Bạn đang ở sân bay nào?', 'Bạn cần tìm nơi nghỉ gần sân bay nào?'],
  party: ['Bạn đi bao nhiêu người và cần mấy phòng?', 'Nhóm mình có bao nhiêu khách, cần bao nhiêu phòng?'],
};
export async function composeConversation({ result, signals, mem, before, learned, fact, aiTurn, composeReply }) {
  const { say, slot, noAi, known, apology, ...out } = result;
  const strategy = chooseStrategy(signals, result, before);
  let body = fact && apology ? result.text.slice(apology.length) : result.text;
  const vi = !mem.lang || mem.lang === 'vi';
  // All rendered business facts, confirmations, cards, prices, and actions stay intact.
  if (vi && say === 'greet' && before.greeted) body = 'Mình vẫn ở đây để hỗ trợ bạn. Bạn cần tìm nơi nghỉ hay kiểm tra booking?';
  if (vi && say === 'ask' && !noAi && !before.transaction && !before.confirmation && !signals.multi && !signals.repair && safeSlots.has(slot)) {
    const choices = variants[slot];
    // Only allow a rewrite of a known plain question; preserve examples and other content.
    if (slot === 'airport' && body === 'Bạn cần nơi nghỉ gần sân bay nào?') {
      body = choices[1];
      if (signals.complex && !aiTurn.calls) {
        const generated = await aiTurn.run(composeReply, { type: 'ask', slot, persona: 'v2', strategy, template: result.text }, []);
        if (choices.includes(generated)) body = generated;
      }
    }
  }
  const hasEmpathy = /mệt|xin lỗi|bất tiện|lo lắng/i.test(body);
  let prefix = '';
  if (!before.transaction && !before.confirmation && !hasEmpathy && !before.lastEmpathy) {
    if (strategy === 'empathetic_assistance') prefix = L(mem, 'Mình hiểu bạn đang mệt. ', 'I hear you. ', '我理解您现在的感受。', '힘드신 상황이군요. ');
    else if (strategy === 'urgent_assistance') prefix = L(mem, 'Mình sẽ tập trung vào việc bạn cần ngay. ', "Let's focus on what you need right away. ", '我们先处理您最紧急的需求。', '지금 필요한 것부터 도와드릴게요. ');
  }
  // Only explicit fatigue receives the fatigue wording; worry/disappointment gets neutral acknowledgment.
  if (prefix && strategy === 'empathetic_assistance' && !/\b(met|kiet suc)\b/.test(normalized(before.message))) prefix = L(mem, 'Mình hiểu điều bạn vừa chia sẻ. ', 'I hear you. ', '我理解您刚才说的情况。', '말씀하신 상황을 이해해요. ');
  const ack = learned && say === 'ask' && !before.transaction ? L(mem, `Mình ghi nhận ${learned}. `, `Got it: ${learned}. `, `已了解：${learned}。\n`, `확인했어요: ${learned}. `) : '';
  return { ...out, text: `${prefix}${ack}${fact ? fact + ' ' : ''}${body}` };
}
