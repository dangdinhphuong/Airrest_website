-- Độ tuổi/loại hành khách do chính sách sân bay quyết định (không hardcode): cho phép loại INFANT trong người hưởng.
ALTER TABLE booking_subsidy_passengers DROP CONSTRAINT IF EXISTS booking_subsidy_passengers_passenger_type_check;
ALTER TABLE booking_subsidy_passengers ADD CONSTRAINT booking_subsidy_passengers_passenger_type_check CHECK (passenger_type IN ('ADULT','CHILD','INFANT'));
