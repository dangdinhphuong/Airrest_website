-- Thông tin định danh hành khách delay.
-- Dữ liệu cũ được phép NULL; luồng đặt phòng yêu cầu bổ sung trước khi đặt.
ALTER TABLE delay_flight_pax ADD COLUMN IF NOT EXISTS gender text;
ALTER TABLE delay_flight_pax ADD COLUMN IF NOT EXISTS citizen_id text;

ALTER TABLE delay_flight_pax DROP CONSTRAINT IF EXISTS delay_flight_pax_gender_check;
ALTER TABLE delay_flight_pax
  ADD CONSTRAINT delay_flight_pax_gender_check
  CHECK (gender IS NULL OR gender IN ('MALE','FEMALE'));

ALTER TABLE delay_flight_pax DROP CONSTRAINT IF EXISTS delay_flight_pax_citizen_id_check;
ALTER TABLE delay_flight_pax
  ADD CONSTRAINT delay_flight_pax_citizen_id_check
  CHECK (citizen_id IS NULL OR citizen_id ~ '^[0-9]{12}$');
