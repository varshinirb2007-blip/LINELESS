-- Run after schema.sql and after you have signed up and promoted your account to admin.
with me as (select id from public.profiles where role = 'admin' order by created_at limit 1),
e as (insert into public.establishments(owner_id, name, category, area, prefix, avg_service_minutes, counters)
      select id, 'City General Hospital', 'Hospitals', 'Central', 'A', 6, 2 from me returning id),
s as (insert into public.services(establishment_id, name) select id, x from e, unnest(array['General OPD','Pediatrics','Radiology']) x),
f as (insert into public.parking_facilities(owner_id, establishment_id, name, address, lat, lng)
      select me.id, e.id, 'Central Garage', 'Demo address', 51.5080, -0.1270 from me, e returning id)
insert into public.parking_slots(facility_id, label) select f.id, n::text from f, generate_series(1, 40) n;
-- Replace the lat/lng with real coordinates near the destinations you want to search.
