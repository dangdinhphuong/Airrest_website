// Kênh liên hệ hãng theo mã chuyến. Chỉ số của Vietnam Airlines được xác nhận trên trang của hãng (tra ngày 24/12/2026);
// các số còn lại lấy từ trang tổng hợp nên giao diện nhắc khách kiểm tra lại trên trang chính thức.
export const AIRLINES = {
  VN: { name: 'Vietnam Airlines', phone: '1900 1100', url: 'https://www.vietnamairlines.com', verified: true },
  VJ: { name: 'Vietjet Air', phone: '1900 1886', url: 'https://www.vietjetair.com' },
  QH: { name: 'Bamboo Airways', phone: '1900 1166', url: 'https://www.bambooairways.com' },
  BL: { name: 'Pacific Airlines', phone: '1900 1550', url: 'https://www.pacificairlines.com' },
  VU: { name: 'Vietravel Airlines', phone: '1900 6686', url: 'https://www.vietravelairlines.com' },
};
export const airlineOf = (code) => AIRLINES[String(code).slice(0, 2).toUpperCase()] ?? null;
