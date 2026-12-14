-- Giai đoạn 2 Finance MVP: khách trả TRỰC TIẾP tại khách sạn (không phải tiền AIRREST đã thu).
-- Bản ghi này chỉ theo dõi phần khách còn nợ khách sạn; KHÔNG tạo tiền của AIRREST và KHÔNG đổi nghĩa vụ AIRREST phải trả khách sạn
-- (khoản khách chưa trả vẫn là nghĩa vụ của khách với khách sạn, không tự chuyển thành công nợ AIRREST).
CREATE TABLE IF NOT EXISTS booking_direct_collections (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id      uuid NOT NULL REFERENCES bookings(id),
  hotel_id        uuid NOT NULL REFERENCES hotels(id),
  amount_vnd      bigint NOT NULL CHECK (amount_vnd > 0),
  status          text NOT NULL DEFAULT 'REPORTED' CHECK (status IN ('REPORTED','VERIFIED','REJECTED')),
  source          text NOT NULL DEFAULT 'HOTEL_REPORT' CHECK (source IN ('HOTEL_REPORT','ADMIN_CONFIRMED')),
  reference       text CHECK (reference IS NULL OR length(reference) <= 200),
  note            text CHECK (note IS NULL OR length(note) <= 500),
  payment_id      uuid REFERENCES payments(id),
  reported_by     uuid REFERENCES accounts(id) ON DELETE SET NULL,
  decided_by      uuid REFERENCES accounts(id) ON DELETE SET NULL,
  decided_at      timestamptz,
  decision_note   text CHECK (decision_note IS NULL OR length(decision_note) <= 500),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT booking_direct_collections_decided CHECK ((status = 'REPORTED') = (decided_at IS NULL))
);
CREATE INDEX IF NOT EXISTS booking_direct_collections_booking ON booking_direct_collections (booking_id, status);
CREATE INDEX IF NOT EXISTS booking_direct_collections_hotel ON booking_direct_collections (hotel_id, status, created_at DESC);
