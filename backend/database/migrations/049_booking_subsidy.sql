-- Giai đoạn 1 Finance MVP: subsidy gắn vào booking. Chỉ thêm, không đổi/xóa dữ liệu hay bảng cũ.
-- Tái dùng finance_airport_subsidy_policy_versions / finance_passenger_verification_results / finance_airport_subsidy_reservations (044).
-- Mốc reserve/consume/release dưới đây là MẶC ĐỊNH TẠM chờ Owner chốt OQ-06 (xem GAP_AUDIT_REPORT mục Giai đoạn 1).

-- 1) Luật tính quyền lợi nằm trong phiên bản chính sách (tier theo delay/khoảng cách, mức theo người lớn/trẻ em, trần booking, ngân sách).
ALTER TABLE finance_airport_subsidy_policy_versions ADD COLUMN IF NOT EXISTS award_rules jsonb NOT NULL DEFAULT '{}';

-- 2) Snapshot subsidy của một booking (một dòng / booking). subsidy_used <= room_eligible là bất biến cứng.
CREATE TABLE IF NOT EXISTS booking_subsidies (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id          uuid NOT NULL UNIQUE REFERENCES bookings(id),
  legal_entity_id     uuid NOT NULL REFERENCES finance_legal_entities(id),
  policy_version_id   uuid NOT NULL,
  flight_id           uuid NOT NULL REFERENCES flights(id),
  status              text NOT NULL DEFAULT 'RESERVED' CHECK (status IN ('RESERVED','CONSUMED','RELEASED')),
  delay_minutes       integer,
  distance_km         integer,
  award_total_vnd     bigint NOT NULL CHECK (award_total_vnd >= 0),
  room_eligible_vnd   bigint NOT NULL CHECK (room_eligible_vnd >= 0),
  subsidy_used_vnd    bigint NOT NULL CHECK (subsidy_used_vnd >= 0),
  customer_payable_vnd bigint NOT NULL CHECK (customer_payable_vnd >= 0),
  rules_snapshot      jsonb NOT NULL DEFAULT '{}',
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT booking_subsidies_policy_fk FOREIGN KEY (policy_version_id, legal_entity_id)
    REFERENCES finance_airport_subsidy_policy_versions(id, legal_entity_id),
  CONSTRAINT booking_subsidies_cap CHECK (subsidy_used_vnd <= award_total_vnd AND subsidy_used_vnd <= room_eligible_vnd)
);
CREATE INDEX IF NOT EXISTS booking_subsidies_policy_active ON booking_subsidies (policy_version_id) WHERE status <> 'RELEASED';

-- 3) Từng hành khách được hưởng. Mỗi hành khách sân bay (pax_id) chỉ được giữ/dùng ở MỘT booking còn hiệu lực.
CREATE TABLE IF NOT EXISTS booking_subsidy_passengers (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_subsidy_id      uuid NOT NULL REFERENCES booking_subsidies(id) ON DELETE CASCADE,
  pax_id                  uuid NOT NULL REFERENCES delay_flight_pax(id),
  payer_id                uuid NOT NULL REFERENCES payers(id),
  passenger_type          text NOT NULL CHECK (passenger_type IN ('ADULT','CHILD')),
  award_vnd               bigint NOT NULL CHECK (award_vnd >= 0),
  verification_result_id  uuid NOT NULL,
  reservation_id          uuid NOT NULL,
  active                  boolean NOT NULL DEFAULT true,
  created_at              timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS booking_subsidy_passengers_pax_active ON booking_subsidy_passengers (pax_id) WHERE active;
CREATE INDEX IF NOT EXISTS booking_subsidy_passengers_booking ON booking_subsidy_passengers (booking_subsidy_id);

-- 4) Phân bổ xuống từng dòng phòng / từng đêm (đơn theo giờ: night_no = 1). sum(subsidy_vnd) = subsidy_used (kiểm ở service + test).
CREATE TABLE IF NOT EXISTS booking_subsidy_lines (
  booking_subsidy_id  uuid NOT NULL REFERENCES booking_subsidies(id) ON DELETE CASCADE,
  line_no             integer NOT NULL CHECK (line_no > 0),
  night_no            integer NOT NULL CHECK (night_no > 0),
  gross_vnd           bigint NOT NULL CHECK (gross_vnd >= 0),
  subsidy_vnd         bigint NOT NULL CHECK (subsidy_vnd >= 0 AND subsidy_vnd <= gross_vnd),
  PRIMARY KEY (booking_subsidy_id, line_no, night_no)
);

-- 5) Vòng đời theo trạng thái booking, đặt ở DB để không sót đường chuyển trạng thái nào (hủy/từ chối/hết hạn nằm ở nhiều service):
--    CHECKED_IN -> CONSUMED; CANCELLED/REJECTED/EXPIRED/NO_SHOW (khi còn RESERVED) -> RELEASED, nhả quota hành khách + ngân sách.
CREATE OR REPLACE FUNCTION booking_subsidy_follow_booking() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s record;
BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  SELECT * INTO s FROM booking_subsidies WHERE booking_id = NEW.id FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;
  PERFORM set_config('app.finance_legal_entity_id', s.legal_entity_id::text, true);
  IF NEW.status = 'CHECKED_IN' AND s.status = 'RESERVED' THEN
    UPDATE finance_airport_subsidy_reservations r
       SET state = 'CONSUMED', consume_key = 'booking-subsidy:' || p.pax_id::text
      FROM booking_subsidy_passengers p
     WHERE p.booking_subsidy_id = s.id AND p.reservation_id = r.id AND p.active;
    UPDATE booking_subsidies SET status = 'CONSUMED', updated_at = now() WHERE id = s.id;
  ELSIF NEW.status IN ('CANCELLED','REJECTED','EXPIRED','NO_SHOW') AND s.status = 'RESERVED' THEN
    UPDATE finance_airport_subsidy_reservations r SET state = 'RELEASED'
      FROM booking_subsidy_passengers p
     WHERE p.booking_subsidy_id = s.id AND p.reservation_id = r.id AND p.active AND r.state = 'RESERVED';
    UPDATE booking_subsidy_passengers SET active = false WHERE booking_subsidy_id = s.id;
    UPDATE booking_subsidies SET status = 'RELEASED', updated_at = now() WHERE id = s.id;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS booking_subsidy_follow_booking ON bookings;
CREATE TRIGGER booking_subsidy_follow_booking AFTER UPDATE OF status ON bookings
  FOR EACH ROW EXECUTE FUNCTION booking_subsidy_follow_booking();
