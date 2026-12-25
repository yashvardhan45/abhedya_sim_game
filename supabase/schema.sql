-- Abhedya online accounts (optional). Run once in your Supabase project: SQL Editor → New query → paste → Run.
-- Safe to run again after changes. Each player can read and write only their own rows (row-level security),
-- which is why the game's publishable key can live in the browser and in a public repository.

-- ---------- tables ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Commander' check (char_length(display_name) between 1 and 24),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.runs (
  id uuid primary key,                       -- made on the device, so a retried upload never duplicates a battle
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mode text not null check (mode in ('command', 'gunner')),
  kind text not null check (char_length(kind) <= 16),           -- 'theatre', 'gunner'; 'full' and 'drill' are old
  tier smallint check (tier between 1 and 5),                    -- drills only
  scenario text not null check (char_length(scenario) <= 32),    -- attack pattern
  asset text not null check (char_length(asset) <= 32),          -- what was defended
  posture text not null check (char_length(posture) <= 32),      -- magazines
  settings jsonb not null default '{}'::jsonb check (pg_column_size(settings) <= 4096),  -- the whole setup
  seed integer,                                                  -- with settings and actions, replays the battle
  grades jsonb not null default '{}'::jsonb,                     -- { defence, strike }
  score smallint check (score between 0 and 100),                -- shield left, or share stopped, in %
  xp integer not null default 0 check (xp between 0 and 1000),
  stats jsonb not null default '{}'::jsonb check (pg_column_size(stats) <= 8192),
  created_at timestamptz not null default now()
);

create index if not exists runs_user_created_idx on public.runs (user_id, created_at desc);

-- ---------- access: your own rows only ----------
alter table public.profiles enable row level security;
alter table public.runs enable row level security;

-- Supabase grants every right on new tables by default; keep only what the game uses (RLS still decides which rows)
revoke all on public.profiles, public.runs from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert on public.runs to authenticated;

drop policy if exists "read own profile" on public.profiles;
drop policy if exists "create own profile" on public.profiles;
drop policy if exists "update own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "create own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "update own profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- battles are read and added, never edited; deleting the account removes them all
drop policy if exists "read own runs" on public.runs;
drop policy if exists "add own runs" on public.runs;
create policy "read own runs" on public.runs for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own runs" on public.runs for insert to authenticated with check ((select auth.uid()) = user_id);

-- ---------- helpers ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- XP and battle count for the signed-in player (the game downloads at most the newest 1000 battles)
create or replace function public.my_totals()
returns table (battles bigint, xp bigint)
language sql stable security invoker set search_path = '' as $$
  select count(*), coalesce(sum(r.xp), 0) from public.runs r where r.user_id = (select auth.uid());
$$;
revoke execute on function public.my_totals() from public, anon;
grant execute on function public.my_totals() to authenticated;

-- The signed-in player's best run of each campaign mission, however old: campaign progress is read from these
create or replace function public.my_missions()
returns setof public.runs
language sql stable security invoker set search_path = '' as $$
  select distinct on (r.scenario) r.* from public.runs r
  where r.user_id = (select auth.uid()) and r.kind = 'theatre' and r.asset = 'campaign'
    and jsonb_typeof(r.stats -> 'points') = 'number'
  order by r.scenario, r.stats -> 'points' desc, r.created_at desc;
$$;
revoke execute on function public.my_missions() from public, anon;
grant execute on function public.my_missions() to authenticated;

-- "Delete account and all data": removes the signed-in user; their profile and battles go with it.
-- It takes no arguments on purpose: it can only ever delete the caller.
create or replace function public.delete_my_account()
returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
