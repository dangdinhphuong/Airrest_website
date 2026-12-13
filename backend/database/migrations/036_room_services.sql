-- Hotel-owned, reusable services included with room types.
CREATE TABLE hotel_room_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id uuid NOT NULL REFERENCES hotels(id),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hotel_id, id)
);
CREATE UNIQUE INDEX hotel_room_services_name ON hotel_room_services (hotel_id, lower(name));

-- Composite foreign keys prevent associating a service from another hotel.
ALTER TABLE room_types ADD CONSTRAINT room_types_hotel_id_id_unique UNIQUE (hotel_id, id);
CREATE TABLE room_type_services (
  hotel_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  service_id uuid NOT NULL,
  PRIMARY KEY (room_type_id, service_id),
  FOREIGN KEY (hotel_id, room_type_id) REFERENCES room_types(hotel_id, id) ON DELETE CASCADE,
  FOREIGN KEY (hotel_id, service_id) REFERENCES hotel_room_services(hotel_id, id)
);
CREATE INDEX room_type_services_service ON room_type_services(service_id);
