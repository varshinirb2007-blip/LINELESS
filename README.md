# LINELESS

**No lines. No waiting. Just your time.**

LINELESS is a smart queue and parking management platform. People book a digital token, watch their live position, and get alerted as their turn approaches. They can also find, view and reserve parking before they arrive. Establishments (hospitals, banks, salons, offices and more) run their queues and garages from an admin console.

**Live demo:** https://lineless-rho.vercel.app

> The establishments and garages in the demo are sample data.

## Features

**Digital queue**
- Pick a service category, search for a location, and see whether it is accepting tokens
- Get a unique, ordered token (for example `A024`) with an estimated wait
- Live tracker: your token, now serving, people ahead, estimated wait, progress bar, and status (Waiting / Almost your turn / Your turn)
- Cancel a token at any time; only one active token per establishment per person
- Alerts when you are close and when it is your turn

**Smart parking**
- Search a destination and see nearby garages with distances
- Live capacity, occupied, reserved and available counts
- Slot grid with entry and exit, colour legend, and your own reservations highlighted
- Reserve several spaces at once, held for 30 minutes, release at any time
- Schematic map (default) or OpenStreetMap street view

**Accounts and dashboards**
- Email sign-up and login, with role-based access (customer or admin)
- User dashboard: active tokens, parking reservations, notifications, history, profile
- Admin console: call next, skip, pause or resume, add or remove counters, walk-in tokens, cancel tokens, manage parking slots and capacity, register establishments and garages

## Tech stack

- React 18 and Vite
- Tailwind CSS
- Supabase: Postgres, Auth, Row Level Security and Realtime
- Leaflet and OpenStreetMap (street map view and address search)

Queue order, token numbers and parking reservations are handled by database functions, so two people booking at the same moment can never get the same token or the same slot.

## Getting started

### 1. Create a Supabase project

Create a free project at [supabase.com](https://supabase.com).

### 2. Set up the database

In the Supabase **SQL Editor**, run these files in order:

1. `schema.sql`: tables, security rules, queue and parking functions, realtime
2. `schema_update.sql`: persistent notifications
3. The permissions block below
4. Sign up in the app, then make your account an admin (see below)
5. `seed_plain.sql`: sample establishments, queues and garages

Permissions block (lets signed-in and signed-out visitors read what they should; Row Level Security still protects the data):

```sql
grant usage on schema public to anon, authenticated;
grant select on public.establishments, public.services,
                public.parking_facilities, public.parking_slots to anon, authenticated;
grant insert, update on public.establishments to authenticated;
grant insert, update, delete on public.services to authenticated;
grant insert, update, delete on public.parking_facilities to authenticated;
grant insert, update, delete on public.parking_slots to authenticated;
grant select on public.tokens, public.parking_reservations, public.notifications to authenticated;
grant select on public.profiles to authenticated;
grant select on public.queue_stats, public.parking_facility_stats to anon, authenticated;
```

### 3. Make yourself an admin

Admin rights are set only from the SQL Editor, never from the app:

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'YOUR_EMAIL');
```

### 4. Configure the app

```bash
cp .env.example .env
```

Fill in `.env` with your project URL and publishable (anon) key from **Project Settings, API Keys**:

```
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-key
```

Never put a `secret` or `service_role` key in this app.

### 5. Run it

```bash
npm install
npm run dev
```

Open the address it prints (usually `http://localhost:5173`).

In Supabase, under **Authentication, URL Configuration**, set the Site URL to your app address, and add it to the Redirect URLs, so confirmation emails return to the right place. While testing, you can turn off **Confirm email** under **Authentication, Sign In / Providers, Email**.

## Deploying

The app is a static Vite build and deploys on Vercel or Netlify:

1. Push the repository to GitHub
2. Import it into Vercel
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables
4. Deploy, then add the live address to Supabase's Site URL and Redirect URLs

To update the live site, commit and push to `main`; Vercel redeploys automatically.

## Project structure

```
src/
  App.jsx            page layout, navigation, hero
  Queue.jsx          service selection, token booking, live tracker
  Parking.jsx        parking search, slot grid, schematic and street maps
  Dashboard.jsx      user dashboard
  Admin.jsx          queue controls
  AdminExtras.jsx    establishment registration, parking management
  Auth.jsx           login and sign-up
  lib/lineless.js    Supabase client and API helpers
schema.sql           database schema, security rules, functions
schema_update.sql    notifications
seed_plain.sql       sample data
```

## Troubleshooting

- **Blank page:** the two `VITE_` environment variables are missing or misspelled. Fix them and restart the dev server, or redeploy on Vercel.
- **`permission denied for table ...`:** run the permissions block above.
- **No admin link after promoting yourself:** log out and back in.
- **Confirmation email goes to a localhost error page:** set the Site URL in Supabase to your real app address.

## Roadmap

- Email, SMS and push notifications through Supabase Edge Functions
- Automatic expiry of unused parking reservations with `pg_cron`
- Real geocoding provider for production traffic
- Per-service queues and multiple counters with separate token sequences

## Author

Built by Varshini.
