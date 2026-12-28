create table if not exists public.sensitive_change_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid references public.profiles(id) on delete set null,
  action text not null check (action in ('publisher.create','publisher.edit','publisher.delete','publisher.pin','publisher.group')),
  target_id uuid,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','processing','approved','rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
alter table public.sensitive_change_requests enable row level security;
revoke all on public.sensitive_change_requests from anon, authenticated;
grant select on public.sensitive_change_requests to authenticated;
create policy sensitive_requests_read on public.sensitive_change_requests for select to authenticated
using (requested_by = (select auth.uid()) or (select public.is_admin()));

create or replace function public.request_sensitive_change(p_action text, p_target uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare result uuid;
begin
  if not public.is_admin() or not public.is_active_publisher() then raise exception 'Active elder required'; end if;
  if p_action not in ('publisher.create','publisher.edit','publisher.delete','publisher.pin','publisher.group') then raise exception 'Invalid action'; end if;
  if p_action = 'publisher.create' and coalesce(p_payload->>'role','publisher') = 'admin'
     then raise exception 'Configure the installation owner before creating elder accounts'; end if;
  insert into public.sensitive_change_requests(requested_by, action, target_id, payload)
  values (auth.uid(), p_action, p_target, coalesce(p_payload, '{}'::jsonb)) returning id into result;
  return result;
end $$;

create or replace function public.claim_sensitive_change(p_id uuid, p_decision text)
returns public.sensitive_change_requests language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.sensitive_change_requests;
begin
  if not public.is_admin() or not public.is_active_publisher() then raise exception 'Active elder required'; end if;
  if p_decision not in ('approve','reject') then raise exception 'Invalid decision'; end if;
  select * into r from public.sensitive_change_requests where id = p_id for update;
  if not found or r.status <> 'pending' then raise exception 'Request is no longer pending'; end if;
  if r.requested_by = auth.uid() then raise exception 'Another elder must review this request'; end if;
  if p_decision = 'approve' and not exists (select 1 from public.profiles where id = r.requested_by and role = 'admin' and is_active) then
    raise exception 'The requester is no longer an active elder';
  end if;
  update public.sensitive_change_requests set status = case when p_decision = 'approve' then 'processing' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = p_id returning * into r;
  return r;
end $$;

create or replace function public.finish_sensitive_change(p_id uuid, p_success boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() or not public.is_active_publisher() then raise exception 'Active elder required'; end if;
  update public.sensitive_change_requests set status = case when p_success then 'approved' else 'pending' end,
    reviewed_by = case when p_success then reviewed_by else null end,
    reviewed_at = case when p_success then reviewed_at else null end
    where id = p_id and reviewed_by = auth.uid() and status = 'processing';
  if not found then raise exception 'Request is not claimed by this elder'; end if;
end $$;
revoke all on function public.request_sensitive_change(text,uuid,jsonb), public.claim_sensitive_change(uuid,text), public.finish_sensitive_change(uuid,boolean) from public;
grant execute on function public.request_sensitive_change(text,uuid,jsonb), public.claim_sensitive_change(uuid,text), public.finish_sensitive_change(uuid,boolean) to authenticated;

create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text,
  action text not null,
  resource text not null,
  record_id text,
  created_at timestamptz not null default now()
);
create index if not exists activity_log_created_idx on public.activity_log(created_at desc);
alter table public.activity_log enable row level security;
revoke all on public.activity_log from anon, authenticated;
grant select on public.activity_log to authenticated;
create policy activity_log_read on public.activity_log for select to authenticated
using (actor_id = (select auth.uid()) or (select public.is_admin()));

-- Log metadata only. Never record PINs, passwords, profile contents or request payloads.
create or replace function public.record_workspace_activity()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare actor uuid := auth.uid(); rid text; actor_label text; row_data jsonb;
begin
  if actor is null then return coalesce(new, old); end if;
  row_data := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  rid := row_data->>'id';
  select full_name into actor_label from public.profiles where id = actor;
  insert into public.activity_log(actor_id, actor_name, action, resource, record_id)
  values (actor, actor_label,
    case when tg_op = 'UPDATE' and tg_table_name in ('sensitive_change_requests','deletion_requests','profile_change_requests','congregation_name_requests')
      and row_data->>'status' in ('approved','rejected') then row_data->>'status' else lower(tg_op) end, tg_table_name, rid);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['contacts','visits','visit_participants','territories','territory_history','groups','profiles','deletion_requests','profile_change_requests','congregation_name_requests','congregation_settings','sensitive_change_requests'] loop
    execute format('drop trigger if exists workspace_activity on public.%I', t);
    execute format('create trigger workspace_activity after insert or update or delete on public.%I for each row execute function public.record_workspace_activity()', t);
  end loop;
end $$;

-- Account fields are managed through the server or approval functions.
revoke update on public.profiles from authenticated;
revoke update (group_id, role, is_active, login_name, full_name, first_name, last_name, pin_encrypted) on public.profiles from authenticated;
grant update (accent_color, theme_preference) on public.profiles to authenticated;

notify pgrst, 'reload schema';
-- Extend the existing profile approval workflow to elders.
drop policy if exists "Active publishers can request own profile changes" on public.profile_change_requests;
create policy "Active users can request own profile changes" on public.profile_change_requests
for insert to authenticated with check (
  requested_by = (select auth.uid()) and status = 'pending'
  and reviewed_by is null and reviewed_at is null
  and (select public.is_active_publisher())
  and length(trim(requested_full_name)) between 2 and 161
);
revoke execute on function public.update_own_admin_profile_name_parts(text,text) from authenticated, public;
revoke execute on function public.update_own_admin_profile_name(text) from authenticated, public;

-- Prevent approving one's own deletion even through the database API.
create or replace function public.require_other_deletion_reviewer()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.status = 'pending' and new.status in ('approved','rejected')
     and old.requested_by = auth.uid() then
    raise exception 'Another elder must review this deletion request' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists require_other_deletion_reviewer on public.deletion_requests;
create trigger require_other_deletion_reviewer before update on public.deletion_requests
for each row execute function public.require_other_deletion_reviewer();

-- Remove any previously granted column-level update rights as well.
do $$
declare cols text;
begin
  select string_agg(quote_ident(attname), ', ' order by attnum) into cols
  from pg_attribute where attrelid = 'public.profiles'::regclass and attnum > 0 and not attisdropped;
  execute format('revoke update (%s) on public.profiles from authenticated', cols);
end $$;
grant update (accent_color, theme_preference) on public.profiles to authenticated;

create or replace function public.notify_sensitive_change_review()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status in ('approved','rejected') and old.status is distinct from new.status
     and new.requested_by is not null then
    insert into public.user_notifications(recipient_id, title, message, href)
    values (new.requested_by, 'Account request reviewed',
      'Your account change request was ' || new.status || '.', '/settings');
  end if;
  return new;
end $$;
drop trigger if exists notify_sensitive_change_review on public.sensitive_change_requests;
create trigger notify_sensitive_change_review after update on public.sensitive_change_requests
for each row execute function public.notify_sensitive_change_review();

notify pgrst, 'reload schema';
-- Notify other elders when an account change is submitted.
create or replace function public.notify_sensitive_change_requested()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.user_notifications(recipient_id, title, message, href)
  select id, 'Account approval requested', 'An account change needs another elder’s review.', '/settings'
  from public.profiles
  where role = 'admin' and is_active and id is distinct from new.requested_by;
  return new;
end $$;
drop trigger if exists notify_sensitive_change_requested on public.sensitive_change_requests;
create trigger notify_sensitive_change_requested after insert on public.sensitive_change_requests
for each row execute function public.notify_sensitive_change_requested();
notify pgrst, 'reload schema';
