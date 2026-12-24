-- Hồ sơ nhờ Airrest làm việc với hãng về quyền lợi khi chậm/hủy chuyến. Mỗi hồ sơ gắn một ticket hỗ trợ
-- (dùng chung tin nhắn, tệp đính kèm, tra cứu mã + SĐT). Airrest KHÔNG gửi tự động sang hãng: nhân viên gửi và cập nhật trạng thái.
CREATE TABLE airline_claims (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id    uuid NOT NULL UNIQUE REFERENCES support_tickets(id) ON DELETE CASCADE,
  flight_id    uuid NOT NULL REFERENCES flights(id),
  phone        text NOT NULL,                        -- E.164, để chặn hồ sơ trùng
  pnr          text NOT NULL CHECK (pnr ~ '^[A-Z0-9]{6}$'),
  requests     text[] NOT NULL CHECK (cardinality(requests) > 0),
  status       text NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED','SENT_TO_AIRLINE','AIRLINE_REPLIED','COMPLETED','REJECTED')),
  consented_at timestamptz NOT NULL,                 -- khách đồng ý ủy quyền cho Airrest
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX airline_claims_open ON airline_claims (flight_id, phone) WHERE status NOT IN ('COMPLETED','REJECTED');
CREATE INDEX airline_claims_flight ON airline_claims (flight_id);
