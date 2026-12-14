export function checkManualPayment(input) {
  const bookingId = String(input?.bookingId || '').trim();
  const reference = String(input?.reference || '').trim();
  const note = String(input?.note || '').trim();
  const amountText = String(input?.amountVnd || '').trim();
  const amountVnd = Number(amountText);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bookingId)) return { ok: false, error: 'Mã booking phải là UUID hợp lệ.' };
  if (!/^\d+$/.test(amountText) || !Number.isSafeInteger(amountVnd) || amountVnd <= 0) return { ok: false, error: 'Số tiền phải là số nguyên dương.' };
  if (reference.length < 3 || reference.length > 200) return { ok: false, error: 'Mã tham chiếu cần từ 3 đến 200 ký tự.' };
  if (note.length > 500) return { ok: false, error: 'Ghi chú tối đa 500 ký tự.' };
  return { ok: true, body: { bookingId, amountVnd, reference, ...(note && { note }) } };
}

export function paymentSummary(items = []) {
  return items.reduce((acc, item) => {
    acc.total += 1;
    if (item.status === 'SUCCEEDED' || item.status === 'COMPLETED') acc.paid += 1;
    else if (item.status === 'PENDING') acc.pending += 1;
    else acc.attention += 1;
    acc.amountVnd += Number(item.amountVnd) || 0;
    return acc;
  }, { total: 0, paid: 0, pending: 0, attention: 0, amountVnd: 0 });
}
