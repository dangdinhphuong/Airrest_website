ALTER TABLE shuttle_requests ADD COLUMN IF NOT EXISTS pickup_lat double precision;
ALTER TABLE shuttle_requests ADD COLUMN IF NOT EXISTS pickup_lng double precision;
