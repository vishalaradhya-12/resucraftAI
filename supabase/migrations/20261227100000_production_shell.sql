-- ResuCraft production shell
-- Accounts, cloud save, Razorpay entitlements and privacy-safe observability.
-- Run once in the Supabase SQL editor (or via Supabase CLI migrations).
-- RLS is the security boundary: the browser publishable key is public by design,
-- while the service-role/secret key must only exist in Vercel server env vars.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text check (email is null or char_length(email) <= 320),
  display_name text check (display_name is null or char_length(display_name) <= 160),
  plan text not null default 'free' check (plan in ('free', 'pro')),
  plan_source text,
  plan_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'My Resume' check (char_length(title) between 1 and 160),
  resume_data jsonb not null default '{}'::jsonb,
  jd_text text not null default '' check (char_length(jd_text) <= 30000),
  template text not null default 'classic-ats' check (char_length(template) <= 80),
  settings jsonb not null default '{}'::jsonb,
  schema_version integer not null default 1 check (schema_version > 0),
  revision bigint not null default 1 check (revision > 0),
  client_revision bigint not null default 0 check (client_revision >= 0),
  is_primary boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resumes_payload_size check (pg_column_size(resume_data) <= 1048576),
  constraint resumes_settings_size check (pg_column_size(settings) <= 65536)
);

create unique index if not exists resumes_one_primary_per_user
  on public.resumes(user_id)
  where is_primary and deleted_at is null;
create index if not exists resumes_user_updated_idx
  on public.resumes(user_id, updated_at desc)
  where deleted_at is null;

create table if not exists public.resume_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  resume_id uuid references public.resumes(id) on delete set null,
  client_id text not null check (char_length(client_id) between 1 and 120),
  label text not null check (char_length(label) between 1 and 200),
  resume_data jsonb not null default '{}'::jsonb,
  jd_text text not null default '' check (char_length(jd_text) <= 30000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, client_id),
  constraint resume_versions_payload_size check (pg_column_size(resume_data) <= 1048576)
);
create index if not exists resume_versions_user_created_idx
  on public.resume_versions(user_id, created_at desc);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 120),
  role text not null default '' check (char_length(role) <= 200),
  company text not null default '' check (char_length(company) <= 200),
  status text not null default 'Saved'
    check (status in ('Saved', 'Applied', 'Interview', 'Offer', 'Rejected')),
  applied_on date,
  notes text not null default '' check (char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, client_id)
);
create index if not exists applications_user_updated_idx
  on public.applications(user_id, updated_at desc);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'razorpay' check (provider = 'razorpay'),
  provider_customer_id text,
  provider_subscription_id text not null unique,
  provider_plan_id text not null,
  status text not null check (status in (
    'created', 'authenticated', 'active', 'pending', 'halted',
    'paused', 'cancelled', 'completed', 'expired'
  )),
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  cancelled_at timestamptz,
  last_payment_id text,
  raw_status jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_raw_size check (pg_column_size(raw_status) <= 65536)
);
create index if not exists subscriptions_user_status_idx
  on public.subscriptions(user_id, status, current_period_end desc);
create unique index if not exists subscriptions_one_open_per_user
  on public.subscriptions(user_id)
  where status in ('created', 'authenticated', 'active', 'pending', 'halted', 'paused');

create table if not exists public.billing_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'razorpay' check (provider = 'razorpay'),
  provider_event_id text not null,
  event_type text not null check (char_length(event_type) <= 120),
  provider_subscription_id text,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz,
  processing_error text,
  created_at timestamptz not null default now(),
  unique(provider, provider_event_id),
  constraint billing_events_payload_size check (pg_column_size(payload) <= 262144)
);
create index if not exists billing_events_subscription_idx
  on public.billing_events(provider_subscription_id, created_at desc);

create table if not exists public.ai_usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  anonymous_id text check (anonymous_id is null or char_length(anonymous_id) <= 80),
  task text not null check (task in ('parse', 'jd', 'tailor', 'tailor_full', 'chat', 'repair')),
  model text not null check (char_length(model) <= 120),
  status text not null check (status in ('success', 'error', 'rate_limited', 'blocked')),
  funding text not null default 'owner' check (funding in ('owner', 'user_key')),
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  prompt_tokens integer check (prompt_tokens is null or prompt_tokens >= 0),
  output_tokens integer check (output_tokens is null or output_tokens >= 0),
  thoughts_tokens integer check (thoughts_tokens is null or thoughts_tokens >= 0),
  total_tokens integer check (total_tokens is null or total_tokens >= 0),
  estimated_cost_inr numeric(12, 6) check (estimated_cost_inr is null or estimated_cost_inr >= 0),
  error_code text check (error_code is null or char_length(error_code) <= 120),
  release text check (release is null or char_length(release) <= 80),
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_created_idx on public.ai_usage_events(created_at desc);
create index if not exists ai_usage_user_created_idx on public.ai_usage_events(user_id, created_at desc);

create table if not exists public.product_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  anonymous_id text check (anonymous_id is null or char_length(anonymous_id) <= 80),
  event_name text not null check (char_length(event_name) between 1 and 80),
  properties jsonb not null default '{}'::jsonb,
  path text check (path is null or char_length(path) <= 200),
  release text check (release is null or char_length(release) <= 80),
  created_at timestamptz not null default now(),
  constraint product_events_properties_size check (pg_column_size(properties) <= 4096)
);
create index if not exists product_events_name_created_idx
  on public.product_events(event_name, created_at desc);
create index if not exists product_events_user_created_idx
  on public.product_events(user_id, created_at desc);
create index if not exists product_events_anonymous_created_idx
  on public.product_events(anonymous_id, created_at desc)
  where anonymous_id is not null;

create table if not exists public.client_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  anonymous_id text check (anonymous_id is null or char_length(anonymous_id) <= 80),
  fingerprint text not null check (char_length(fingerprint) between 1 and 128),
  message text not null check (char_length(message) between 1 and 1000),
  stack text check (stack is null or char_length(stack) <= 6000),
  path text check (path is null or char_length(path) <= 200),
  release text check (release is null or char_length(release) <= 80),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists client_errors_fingerprint_created_idx
  on public.client_errors(fingerprint, created_at desc);
create index if not exists client_errors_user_created_idx
  on public.client_errors(user_id, created_at desc)
  where user_id is not null;

-- Updated-at triggers.
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
drop trigger if exists resumes_set_updated_at on public.resumes;
create trigger resumes_set_updated_at before update on public.resumes
  for each row execute function public.set_updated_at();
drop trigger if exists resume_versions_set_updated_at on public.resume_versions;
create trigger resume_versions_set_updated_at before update on public.resume_versions
  for each row execute function public.set_updated_at();
drop trigger if exists applications_set_updated_at on public.applications;
create trigger applications_set_updated_at before update on public.applications
  for each row execute function public.set_updated_at();
drop trigger if exists subscriptions_set_updated_at on public.subscriptions;
create trigger subscriptions_set_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- Invisible storage-abuse caps. These are far above normal human use and do
-- not limit Pro product usage; they stop a scripted account filling storage.
create or replace function public.enforce_resucraft_row_limit()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  row_count bigint;
  row_limit integer := tg_argv[0]::integer;
begin
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name)
    into row_count using new.user_id;
  if row_count >= row_limit then
    raise exception 'ResuCraft storage limit reached for %', tg_table_name
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists resumes_row_limit on public.resumes;
create trigger resumes_row_limit before insert on public.resumes
  for each row execute function public.enforce_resucraft_row_limit('20');
drop trigger if exists resume_versions_row_limit on public.resume_versions;
create trigger resume_versions_row_limit before insert on public.resume_versions
  for each row execute function public.enforce_resucraft_row_limit('200');
drop trigger if exists applications_row_limit on public.applications;
create trigger applications_row_limit before insert on public.applications
  for each row execute function public.enforce_resucraft_row_limit('2000');

-- Create a profile as soon as Supabase Auth creates the user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles(id, email, display_name)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = coalesce(public.profiles.display_name, excluded.display_name);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for users created before this migration.
insert into public.profiles(id, email, display_name)
select id, email, nullif(raw_user_meta_data ->> 'full_name', '')
from auth.users
on conflict (id) do nothing;

-- Row Level Security.
alter table public.profiles enable row level security;
alter table public.resumes enable row level security;
alter table public.resume_versions enable row level security;
alter table public.applications enable row level security;
alter table public.subscriptions enable row level security;
alter table public.billing_events enable row level security;
alter table public.ai_usage_events enable row level security;
alter table public.product_events enable row level security;
alter table public.client_errors enable row level security;

-- Least-privilege Data API grants. RLS below is still mandatory.
revoke all on public.profiles from anon, authenticated;
revoke all on public.resumes from anon, authenticated;
revoke all on public.resume_versions from anon, authenticated;
revoke all on public.applications from anon, authenticated;
revoke all on public.subscriptions from anon, authenticated;
revoke all on public.billing_events from anon, authenticated;
revoke all on public.ai_usage_events from anon, authenticated;
revoke all on public.product_events from anon, authenticated;
revoke all on public.client_errors from anon, authenticated;

grant select on public.profiles to authenticated;
grant update(display_name) on public.profiles to authenticated;
grant select, insert, update, delete on public.resumes to authenticated;
grant select, insert, update, delete on public.resume_versions to authenticated;
grant select, insert, update, delete on public.applications to authenticated;
grant select on public.subscriptions to authenticated;

grant all on public.profiles to service_role;
grant all on public.resumes to service_role;
grant all on public.resume_versions to service_role;
grant all on public.applications to service_role;
grant all on public.subscriptions to service_role;
grant all on public.billing_events to service_role;
grant all on public.ai_usage_events to service_role;
grant all on public.product_events to service_role;
grant all on public.client_errors to service_role;

-- Policies: each signed-in user can reach only their own rows.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists resumes_select_own on public.resumes;
create policy resumes_select_own on public.resumes
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists resumes_insert_own on public.resumes;
create policy resumes_insert_own on public.resumes
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists resumes_update_own on public.resumes;
create policy resumes_update_own on public.resumes
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists resumes_delete_own on public.resumes;
create policy resumes_delete_own on public.resumes
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists resume_versions_select_own on public.resume_versions;
create policy resume_versions_select_own on public.resume_versions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists resume_versions_insert_own on public.resume_versions;
create policy resume_versions_insert_own on public.resume_versions
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      resume_id is null
      or exists (
        select 1 from public.resumes
        where resumes.id = resume_versions.resume_id
          and resumes.user_id = (select auth.uid())
      )
    )
  );
drop policy if exists resume_versions_update_own on public.resume_versions;
create policy resume_versions_update_own on public.resume_versions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      resume_id is null
      or exists (
        select 1 from public.resumes
        where resumes.id = resume_versions.resume_id
          and resumes.user_id = (select auth.uid())
      )
    )
  );
drop policy if exists resume_versions_delete_own on public.resume_versions;
create policy resume_versions_delete_own on public.resume_versions
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists applications_select_own on public.applications;
create policy applications_select_own on public.applications
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists applications_insert_own on public.applications;
create policy applications_insert_own on public.applications
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists applications_update_own on public.applications;
create policy applications_update_own on public.applications
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists applications_delete_own on public.applications;
create policy applications_delete_own on public.applications
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists subscriptions_select_own on public.subscriptions;
create policy subscriptions_select_own on public.subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);

-- No browser policies for billing_events or telemetry tables. Writes go through
-- Vercel functions using the service role after validation/rate limiting.

-- Operator views. Keep them service-role only.
create or replace view public.daily_ai_cost
with (security_invoker = true) as
select
  date_trunc('day', created_at) as day,
  task,
  model,
  funding,
  count(*) as requests,
  count(*) filter (where status = 'success') as successes,
  coalesce(sum(total_tokens), 0) as total_tokens,
  coalesce(sum(estimated_cost_inr), 0) as estimated_cost_inr,
  round(avg(latency_ms)) as avg_latency_ms
from public.ai_usage_events
group by 1, 2, 3, 4;

create or replace view public.daily_product_funnel
with (security_invoker = true) as
select
  date_trunc('day', created_at) as day,
  event_name,
  count(*) as events,
  count(distinct coalesce(user_id::text, anonymous_id)) as actors
from public.product_events
group by 1, 2;

create or replace view public.recent_client_errors
with (security_invoker = true) as
select
  fingerprint,
  max(message) as sample_message,
  count(*) as occurrences,
  min(created_at) as first_seen,
  max(created_at) as last_seen,
  max(release) as latest_release
from public.client_errors
where created_at >= now() - interval '30 days'
group by fingerprint;

revoke all on public.daily_ai_cost from anon, authenticated;
revoke all on public.daily_product_funnel from anon, authenticated;
revoke all on public.recent_client_errors from anon, authenticated;
grant select on public.daily_ai_cost to service_role;
grant select on public.daily_product_funnel to service_role;
grant select on public.recent_client_errors to service_role;

-- Exact owner-funded AI spend for the optional daily circuit breaker.
create or replace function public.ai_owner_cost_since(since timestamptz)
returns numeric
language sql
security definer
set search_path = public
as $$
  select coalesce(sum(estimated_cost_inr), 0)
  from public.ai_usage_events
  where funding = 'owner' and created_at >= since;
$$;
revoke all on function public.ai_owner_cost_since(timestamptz) from public, anon, authenticated;
grant execute on function public.ai_owner_cost_since(timestamptz) to service_role;

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.enforce_resucraft_row_limit() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Retention helper for a scheduled Supabase cron / manual operator run.
-- Billing events are intentionally retained for payment dispute evidence.
create or replace function public.prune_resucraft_telemetry()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.product_events where created_at < now() - interval '180 days';
  delete from public.client_errors where created_at < now() - interval '180 days';
  delete from public.ai_usage_events where created_at < now() - interval '400 days';
end;
$$;
revoke all on function public.prune_resucraft_telemetry() from public, anon, authenticated;
grant execute on function public.prune_resucraft_telemetry() to service_role;
