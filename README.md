# LINELESS
React + Vite + Tailwind + Supabase (Auth, Postgres, Realtime) + OpenStreetMap (Leaflet).
1. Create a Supabase project; run `schema.sql`, sign up in the app, promote your user to admin (last lines of schema.sql), then run `seed.sql`.
2. `cp .env.example .env` and fill in the project URL and anon key.
3. `npm install && npm run dev`
Notes: Nominatim geocoding is for light use only (see its usage policy); use a hosted geocoder in production.
