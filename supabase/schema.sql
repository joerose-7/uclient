-- UClient database. Lives in the same Supabase project as UConnect, so both
-- sites share one Google login. Every object here starts with "crm_" and
-- nothing in this file changes a UConnect table.
--
-- Roles (table crm_team):
--   director  everything, including team, templates, settings and deletes
--   member    works leads: add and edit companies, contacts, activity, tasks, files
--   exec      reads everything, changes nothing
--   pm        sees only the companies whose pm_email is theirs

create table if not exists public.crm_team (
  email text primary key check (email = lower(email)),
  name text not null default '',
  role text not null default 'member' check (role in ('director','member','exec','pm')),
  added_at timestamptz not null default now()
);

create table if not exists public.crm_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  kind text not null default 'lead' check (kind in ('lead','client','past')),
  stage text not null default 'sourced' check (stage in
    ('sourced','emailed','followed','responded','call1','call2','proposal','sow','won','ghosted','declined','later')),
  archived boolean not null default false,
  industry text not null default '',
  website text not null default '',
  about text not null default '',
  quarter text not null default '',
  owner text,                              -- team email; null = open for anyone to claim
  claimed_at timestamptz,
  legacy_owner text not null default '',   -- sourcer name from the old sheets
  next_step text not null default '',
  next_date date,
  revisit_on date,
  fit jsonb not null default '{}'::jsonb,
  handoff jsonb not null default '{}'::jsonb,
  pm_email text,
  checkin_days int not null default 90,
  review text not null default '',         -- import question for a human; blank = fine
  source text not null default '',
  last_activity timestamptz,
  stage_at timestamptz,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_companies_stage on public.crm_companies (archived, stage);

create table if not exists public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.crm_companies(id) on delete cascade,
  first text not null default '',
  last text not null default '',
  title text not null default '',
  email text not null default '',
  phone text not null default '',
  linkedin text not null default '',
  connections text[] not null default '{}',
  notes text not null default '',
  do_not_contact boolean not null default false,
  legacy jsonb not null default '{}'::jsonb,  -- quarter, sourcer and progress from the old sheets
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_contacts_company on public.crm_contacts (company_id);
create index if not exists crm_contacts_email on public.crm_contacts (lower(email));

create table if not exists public.crm_activities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.crm_companies(id) on delete cascade,
  contact_id uuid references public.crm_contacts(id) on delete set null,
  type text not null check (type in ('email','call','meeting','note','stage','file','system')),
  direction text not null default '' check (direction in ('','out','in')),
  subject text not null default '',
  body text not null default '',
  outcome text not null default '',
  template_id uuid,
  points int not null default 0,
  author text not null default '',
  author_name text not null default '',
  happened_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists crm_activities_company on public.crm_activities (company_id, happened_at desc);

create table if not exists public.crm_tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.crm_companies(id) on delete cascade,
  title text not null,
  due date,
  assignee text,
  done_at timestamptz,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.crm_files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.crm_companies(id) on delete cascade,
  name text not null,
  category text not null default 'Other',
  url text not null default '',    -- a link, or
  path text not null default '',   -- a file in the private crm-files bucket
  added_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.crm_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  purpose text not null default 'first' check (purpose in ('first','followup','reconnect','other')),
  subject text not null default '',
  body text not null default '',
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_ai_usage (
  email text not null,
  month text not null,
  count int not null default 0,
  primary key (email, month)
);

-- Sending and AI start OFF. A director turns them on in Settings.
insert into public.crm_settings (key, value) values
  ('launched', 'false'), ('ai_enabled', 'false'), ('digest_enabled', 'false'),
  ('rhythm', '{"first":5,"second":10,"claim":14}'),
  ('goals', '{"weekly_emails":50,"weekly_personal":10,"quarter_emails":1200}'),
  ('cc', '""'), ('ai_cap', '30'), ('ai_quality', '"economy"')
on conflict (key) do nothing;

-- ---------- access rules ----------
create or replace function public.crm_role() returns text
language sql stable security definer set search_path = public as
$$ select role from crm_team where email = lower(coalesce(auth.jwt() ->> 'email','')) $$;

create or replace function public.crm_can_read(cid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select case
     when crm_role() in ('director','member','exec') then true
     when crm_role() = 'pm' then exists (select 1 from crm_companies c
       where c.id = cid and lower(c.pm_email) = lower(coalesce(auth.jwt() ->> 'email','')))
     else false end $$;

create or replace function public.crm_can_edit() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(crm_role() in ('director','member'), false) $$;

create or replace function public.crm_is_director() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(crm_role() = 'director', false) $$;

revoke execute on function public.crm_role(), public.crm_can_read(uuid), public.crm_can_edit(), public.crm_is_director() from public, anon;
grant execute on function public.crm_role(), public.crm_can_read(uuid), public.crm_can_edit(), public.crm_is_director() to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['crm_team','crm_companies','crm_contacts','crm_activities','crm_tasks','crm_files','crm_templates','crm_settings','crm_ai_usage'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  -- rebuild this app's own policies so the file can be re-run
  for t in select format('drop policy %I on public.%I', policyname, tablename) from pg_policies
           where schemaname = 'public' and tablename like 'crm\_%' loop execute t; end loop;
end $$;

create policy crm_team_read on public.crm_team for select to authenticated
  using (crm_role() in ('director','member','exec') or email = lower(coalesce(auth.jwt() ->> 'email','')));
create policy crm_team_add on public.crm_team for insert to authenticated with check (crm_is_director());
create policy crm_team_edit on public.crm_team for update to authenticated
  using (crm_is_director() and email <> lower(coalesce(auth.jwt() ->> 'email',''))) with check (crm_is_director());
create policy crm_team_drop on public.crm_team for delete to authenticated
  using (crm_is_director() and email <> lower(coalesce(auth.jwt() ->> 'email','')));

create policy crm_co_read on public.crm_companies for select to authenticated using (crm_can_read(id));
create policy crm_co_add on public.crm_companies for insert to authenticated with check (crm_can_edit());
create policy crm_co_edit on public.crm_companies for update to authenticated using (crm_can_edit()) with check (crm_can_edit());
create policy crm_co_drop on public.crm_companies for delete to authenticated using (crm_is_director());

create policy crm_ct_read on public.crm_contacts for select to authenticated using (crm_can_read(company_id));
create policy crm_ct_add on public.crm_contacts for insert to authenticated with check (crm_can_edit());
create policy crm_ct_edit on public.crm_contacts for update to authenticated using (crm_can_edit()) with check (crm_can_edit());
create policy crm_ct_drop on public.crm_contacts for delete to authenticated using (crm_is_director());

create policy crm_ac_read on public.crm_activities for select to authenticated using (crm_can_read(company_id));
create policy crm_ac_add on public.crm_activities for insert to authenticated
  with check (crm_can_edit() and author = lower(coalesce(auth.jwt() ->> 'email','')));
create policy crm_ac_edit on public.crm_activities for update to authenticated
  using (crm_can_edit() and (author = lower(coalesce(auth.jwt() ->> 'email','')) or crm_is_director())) with check (crm_can_edit());
create policy crm_ac_drop on public.crm_activities for delete to authenticated
  using (crm_can_edit() and (author = lower(coalesce(auth.jwt() ->> 'email','')) or crm_is_director()));

create policy crm_tk_read on public.crm_tasks for select to authenticated
  using (case when company_id is null then crm_role() in ('director','member','exec') else crm_can_read(company_id) end);
create policy crm_tk_write on public.crm_tasks for insert to authenticated with check (crm_can_edit());
create policy crm_tk_edit on public.crm_tasks for update to authenticated using (crm_can_edit()) with check (crm_can_edit());
create policy crm_tk_drop on public.crm_tasks for delete to authenticated using (crm_can_edit());

create policy crm_fl_read on public.crm_files for select to authenticated using (crm_can_read(company_id));
create policy crm_fl_add on public.crm_files for insert to authenticated with check (crm_can_edit());
create policy crm_fl_drop on public.crm_files for delete to authenticated using (crm_can_edit());

create policy crm_tp_read on public.crm_templates for select to authenticated using (crm_role() in ('director','member','exec'));
create policy crm_tp_write on public.crm_templates for all to authenticated using (crm_is_director()) with check (crm_is_director());

create policy crm_st_read on public.crm_settings for select to authenticated using (crm_role() is not null);
create policy crm_st_write on public.crm_settings for all to authenticated using (crm_is_director()) with check (crm_is_director());

create policy crm_ai_read on public.crm_ai_usage for select to authenticated
  using (email = lower(coalesce(auth.jwt() ->> 'email','')) or crm_is_director());

-- ---------- private file storage (paths start with the company id) ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('crm-files', 'crm-files', false, 10485760) on conflict (id) do nothing;
drop policy if exists crm_files_read on storage.objects;
drop policy if exists crm_files_add on storage.objects;
drop policy if exists crm_files_drop on storage.objects;
create policy crm_files_read on storage.objects for select to authenticated
  using (case when bucket_id = 'crm-files' then public.crm_can_read(nullif(substring(name from '^[0-9a-f-]{36}'),'')::uuid) else false end);
create policy crm_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'crm-files' and public.crm_can_edit() and name ~ '^[0-9a-f-]{36}/');
create policy crm_files_drop on storage.objects for delete to authenticated
  using (bucket_id = 'crm-files' and public.crm_can_edit());

-- First director (run once, with the real email):
-- insert into public.crm_team (email, name, role) values ('you@example.com', 'Your Name', 'director');
