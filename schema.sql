-- LINELESS backend for Supabase (Postgres + Auth + Realtime)
-- Run in the Supabase SQL editor, or save as supabase/migrations/0001_lineless.sql.
-- Design rules:
--   * Clients never write queue or reservation rows directly. They call the RPCs below,
--     which run atomically, so queue order, token numbers and slot reservations stay consistent.
--   * Admin rights come from profiles.role = 'admin', set only by you (SQL editor / service role).

create extension if not exists pgcrypto;

-- ───────── profiles & roles ─────────
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default 'Guest',
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, display_name)
  values (new.id, coalesce(split_part(new.email,'@',1),'Guest'));   -- role is always 'user' here
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'admin')
$$;

-- ───────── establishments & services ─────────
create table public.establishments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  name text not null,
  category text not null check (category in
    ('Hospitals','Restaurants','Banks','Government offices','Shopping centres','Salons','Other services')),
  area text, lat double precision, lng double precision,
  prefix char(1) not null default 'A',
  avg_service_minutes int not null default 5 check (avg_service_minutes > 0),
  counters int not null default 1 check (counters between 1 and 50),
  is_open boolean not null default true,
  queue_paused boolean not null default false,
  last_issued int not null default 0,
  now_serving int not null default 0,
  queue_version int not null default 0,        -- bumped on any token change; clients listen to this
  created_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments on delete cascade,
  name text not null
);

-- ───────── tokens ─────────
create table public.tokens (
  id uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments on delete cascade,
  service_id uuid references public.services,
  user_id uuid references public.profiles,          -- null = walk-in issued by staff
  guest_name text, party_size int not null default 1 check (party_size between 1 and 20),
  seq int not null,
  label text not null,
  status text not null default 'waiting' check (status in ('waiting','serving','done','skipped','cancelled')),
  created_at timestamptz not null default now(),
  called_at timestamptz, completed_at timestamptz,
  unique (establishment_id, seq)                    -- unique, ordered token numbers
);
-- one active token per user per establishment
create unique index one_active_token on public.tokens (establishment_id, user_id)
  where user_id is not null and status in ('waiting','serving');
create index tokens_queue_idx on public.tokens (establishment_id, status, seq);

create function public.bump_queue_version() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update establishments set queue_version = queue_version + 1 where id = new.establishment_id;
  return new;
end $$;
create trigger tokens_bump after insert or update of status on public.tokens
  for each row execute function public.bump_queue_version();

-- ───────── parking ─────────
create table public.parking_facilities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles,
  establishment_id uuid references public.establishments on delete set null,
  name text not null, address text, lat double precision not null, lng double precision not null,
  supports_reservations boolean not null default true
);
create table public.parking_slots (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.parking_facilities on delete cascade,
  label text not null,
  status text not null default 'available' check (status in ('available','occupied','reserved')),
  unique (facility_id, label)
);
create table public.parking_reservations (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.parking_facilities on delete cascade,
  slot_id uuid not null references public.parking_slots on delete cascade,
  user_id uuid not null references public.profiles,
  vehicle_type text not null check (vehicle_type in ('Car','Motorbike','EV','Van')),
  status text not null default 'active' check (status in ('active','released','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes'
);
create unique index one_active_reservation_per_slot on public.parking_reservations (slot_id) where status = 'active';

-- ───────── row level security ─────────
alter table public.profiles             enable row level security;
alter table public.establishments       enable row level security;
alter table public.services             enable row level security;
alter table public.tokens               enable row level security;
alter table public.parking_facilities   enable row level security;
alter table public.parking_slots        enable row level security;
alter table public.parking_reservations enable row level security;

-- profiles: read/update own display name only (role cannot be changed by clients)
create policy "own profile read" on public.profiles for select using (id = auth.uid());
revoke update on public.profiles from authenticated, anon;
grant update (display_name) on public.profiles to authenticated;
create policy "own profile update" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- establishments & services: public read, owner admin writes
create policy "est read"   on public.establishments for select using (true);
create policy "est insert" on public.establishments for insert with check (owner_id = auth.uid() and public.is_admin());
create policy "est update" on public.establishments for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "svc read"   on public.services for select using (true);
create policy "svc write"  on public.services for all
  using (exists (select 1 from establishments e where e.id = establishment_id and e.owner_id = auth.uid()))
  with check (exists (select 1 from establishments e where e.id = establishment_id and e.owner_id = auth.uid()));

-- tokens: users see only their own; establishment owners see their queue. Writes only via RPC.
create policy "tokens read own" on public.tokens for select using (user_id = auth.uid());
create policy "tokens read owner" on public.tokens for select
  using (exists (select 1 from establishments e where e.id = establishment_id and e.owner_id = auth.uid()));

-- parking: public availability, owner manages, users see their reservations
create policy "fac read"  on public.parking_facilities for select using (true);
create policy "fac write" on public.parking_facilities for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.is_admin());
create policy "slot read" on public.parking_slots for select using (true);
create policy "slot owner insert" on public.parking_slots for insert
  with check (exists (select 1 from parking_facilities f where f.id = facility_id and f.owner_id = auth.uid()));
create policy "slot owner update" on public.parking_slots for update   -- toggle available/occupied only
  using (status <> 'reserved' and exists (select 1 from parking_facilities f where f.id = facility_id and f.owner_id = auth.uid()))
  with check (status in ('available','occupied'));
create policy "slot owner delete" on public.parking_slots for delete
  using (status = 'available' and exists (select 1 from parking_facilities f where f.id = facility_id and f.owner_id = auth.uid()));
create policy "res read own"   on public.parking_reservations for select using (user_id = auth.uid());
create policy "res read owner" on public.parking_reservations for select
  using (exists (select 1 from parking_facilities f where f.id = facility_id and f.owner_id = auth.uid()));

-- ───────── queue RPCs ─────────
create function public.take_token(p_establishment uuid, p_service uuid, p_party int default 1, p_guest text default null)
returns public.tokens language plpgsql security definer set search_path = public as $$
declare e establishments; t tokens;
begin
  if auth.uid() is null then raise exception 'Login required'; end if;
  if p_service is not null and not exists (select 1 from services where id = p_service and establishment_id = p_establishment)
    then raise exception 'Invalid service'; end if;
  update establishments set last_issued = last_issued + 1       -- row lock = no duplicate numbers
   where id = p_establishment and is_open and not queue_paused returning * into e;
  if not found then raise exception 'This queue is not accepting tokens'; end if;
  insert into tokens(establishment_id, service_id, user_id, guest_name, party_size, seq, label)
  values (e.id, p_service, auth.uid(), p_guest, p_party, e.last_issued, e.prefix || lpad(e.last_issued::text, 3, '0'))
  returning * into t;
  return t;
exception when unique_violation then
  raise exception 'You already hold an active token here';       -- whole call rolls back, number not burned
end $$;

create function public.issue_walkin(p_establishment uuid, p_guest text default 'Walk-in')
returns public.tokens language plpgsql security definer set search_path = public as $$
declare e establishments; t tokens;
begin
  update establishments set last_issued = last_issued + 1
   where id = p_establishment and owner_id = auth.uid() returning * into e;
  if not found then raise exception 'Not allowed'; end if;
  insert into tokens(establishment_id, guest_name, seq, label)
  values (e.id, p_guest, e.last_issued, e.prefix || lpad(e.last_issued::text, 3, '0')) returning * into t;
  return t;
end $$;

create function public.call_next(p_establishment uuid)
returns public.tokens language plpgsql security definer set search_path = public as $$
declare e establishments; nxt tokens;
begin
  select * into e from establishments where id = p_establishment and owner_id = auth.uid() for update;
  if not found then raise exception 'Not allowed'; end if;
  if e.queue_paused then raise exception 'Queue is paused'; end if;
  update tokens set status = 'done', completed_at = now() where establishment_id = e.id and status = 'serving';
  select * into nxt from tokens where establishment_id = e.id and status = 'waiting' order by seq limit 1 for update skip locked;
  if found then
    update tokens set status = 'serving', called_at = now() where id = nxt.id returning * into nxt;
    update establishments set now_serving = nxt.seq where id = e.id;
  end if;
  return nxt;
end $$;

create function public.skip_current(p_establishment uuid)
returns public.tokens language plpgsql security definer set search_path = public as $$
declare e establishments; nxt tokens;
begin
  select * into e from establishments where id = p_establishment and owner_id = auth.uid() for update;
  if not found then raise exception 'Not allowed'; end if;
  update tokens set status = 'skipped', completed_at = now() where establishment_id = e.id and status = 'serving';
  select * into nxt from tokens where establishment_id = e.id and status = 'waiting' order by seq limit 1 for update skip locked;
  if found then
    update tokens set status = 'serving', called_at = now() where id = nxt.id returning * into nxt;
    update establishments set now_serving = nxt.seq where id = e.id;
  end if;
  return nxt;
end $$;

create function public.cancel_token(p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update tokens t set status = 'cancelled', completed_at = now()
   where t.id = p_token and t.status in ('waiting','serving')
     and (t.user_id = auth.uid() or exists (select 1 from establishments e where e.id = t.establishment_id and e.owner_id = auth.uid()));
  if not found then raise exception 'Token not found or not allowed'; end if;
end $$;

-- the customer's live tracker: position and estimated wait, computed server-side
create function public.my_tokens()
returns table (id uuid, label text, status text, establishment_id uuid, establishment text,
               now_serving_label text, ahead bigint, est_wait_minutes int)
language sql stable security definer set search_path = public as $$
  select t.id, t.label, t.status, e.id, e.name,
         e.prefix || lpad(e.now_serving::text, 3, '0'),
         (select count(*) from tokens x where x.establishment_id = t.establishment_id and x.status = 'waiting' and x.seq < t.seq),
         case when t.status = 'serving' then 0 else
           ceil(((select count(*) from tokens x where x.establishment_id = t.establishment_id and x.status = 'waiting' and x.seq < t.seq) + 1)
                * e.avg_service_minutes::numeric / e.counters)::int end
  from tokens t join establishments e on e.id = t.establishment_id
  where t.user_id = auth.uid() and t.status in ('waiting','serving')
  order by t.created_at
$$;

-- public aggregates only (view runs as owner; exposes counts, never rows)
create view public.queue_stats as
select e.id as establishment_id,
       count(t.*) filter (where t.status = 'waiting') as waiting,
       round(avg(extract(epoch from (t.completed_at - t.called_at)) / 60) filter (where t.status = 'done'), 1) as observed_avg_minutes
from establishments e left join tokens t on t.establishment_id = e.id
group by e.id;
grant select on public.queue_stats to anon, authenticated;

-- ───────── parking RPCs & views ─────────
create function public.reserve_slots(p_facility uuid, p_slots uuid[], p_vehicle text)
returns setof public.parking_reservations language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'Login required'; end if;
  if coalesce(array_length(p_slots,1),0) not between 1 and 6 then raise exception 'Choose 1 to 6 spaces'; end if;
  if not exists (select 1 from parking_facilities where id = p_facility and supports_reservations)
    then raise exception 'Reservations not supported here'; end if;
  select count(*) into n from (select id from parking_slots
     where facility_id = p_facility and id = any(p_slots) and status = 'available' for update) s;
  if n <> array_length(p_slots,1) then raise exception 'One or more spaces were just taken'; end if;
  update parking_slots set status = 'reserved' where id = any(p_slots);
  return query insert into parking_reservations(facility_id, slot_id, user_id, vehicle_type)
    select p_facility, s, auth.uid(), p_vehicle from unnest(p_slots) s returning *;
end $$;

create function public.release_reservation(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r parking_reservations;
begin
  update parking_reservations x set status = 'released'
   where x.id = p_id and x.status = 'active' and (x.user_id = auth.uid()
     or exists (select 1 from parking_facilities f where f.id = x.facility_id and f.owner_id = auth.uid()))
   returning * into r;
  if not found then raise exception 'Reservation not found or not allowed'; end if;
  update parking_slots set status = 'available' where id = r.slot_id;
end $$;

-- schedule with pg_cron:  select cron.schedule('expire-res','* * * * *','select public.expire_reservations()');
create function public.expire_reservations() returns void
language sql security definer set search_path = public as $$
  with x as (update parking_reservations set status = 'expired' where status = 'active' and expires_at < now() returning slot_id)
  update parking_slots set status = 'available' where id in (select slot_id from x);
$$;
revoke all on function public.expire_reservations() from anon, authenticated;

create view public.parking_facility_stats as
select f.id as facility_id, count(s.*) as total,
       count(*) filter (where s.status = 'occupied') as occupied,
       count(*) filter (where s.status = 'reserved') as reserved,
       count(*) filter (where s.status = 'available') as available
from parking_facilities f left join parking_slots s on s.facility_id = f.id group by f.id;
grant select on public.parking_facility_stats to anon, authenticated;

-- nearby facilities (haversine, metres; swap for PostGIS later if you need scale)
create function public.nearby_facilities(p_lat double precision, p_lng double precision, p_radius_m int default 2000)
returns table (facility_id uuid, name text, lat double precision, lng double precision, distance_m int, available bigint, total bigint)
language sql stable set search_path = public as $$
  select f.id, f.name, f.lat, f.lng, d.m::int, st.available, st.total
  from parking_facilities f
  join parking_facility_stats st on st.facility_id = f.id,
  lateral (select 6371000 * 2 * asin(sqrt(
      power(sin(radians(f.lat - p_lat) / 2), 2) +
      cos(radians(p_lat)) * cos(radians(f.lat)) * power(sin(radians(f.lng - p_lng) / 2), 2))) as m) d
  where d.m <= p_radius_m order by d.m
$$;

-- ───────── function permissions ─────────
revoke execute on all functions in schema public from public, anon;
grant execute on function public.take_token, public.issue_walkin, public.call_next, public.skip_current,
  public.cancel_token, public.my_tokens, public.reserve_slots, public.release_reservation, public.is_admin
  to authenticated;
grant execute on function public.nearby_facilities to anon, authenticated;

-- ───────── realtime ─────────
-- establishments: now_serving / queue_version / pause changes reach everyone
-- parking_slots: live availability. tokens & reservations: each user receives only rows RLS lets them read.
alter publication supabase_realtime add table public.establishments, public.tokens,
  public.parking_slots, public.parking_reservations;

-- ───────── make someone an admin (run manually, never from the client) ─────────
-- update public.profiles set role = 'admin' where id = '<auth user uuid>';
