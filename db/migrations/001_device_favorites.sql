-- The cars a visitor saved with the heart while signed out.
-- One row per car per device; the card snapshot is kept so /favorites can
-- render the listing without a second round-trip to the API.
create table if not exists device_favorites (
  id bigserial primary key,
  device_id text not null,
  vehicle_id text not null,
  vehicle jsonb not null,
  created_at timestamptz not null default now(),
  unique (device_id, vehicle_id)
);

create index if not exists device_favorites_device_created_idx
  on device_favorites (device_id, created_at desc);
