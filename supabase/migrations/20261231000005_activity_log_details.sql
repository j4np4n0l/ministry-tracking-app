-- Preserve the names involved in an action even when records are deleted.
alter table public.activity_log add column if not exists subject_name text;
alter table public.activity_log add column if not exists requester_name text;
alter table public.sensitive_change_requests add column if not exists subject_name text;
alter table public.sensitive_change_requests add column if not exists requester_name text;

create or replace function public.snapshot_sensitive_change_names()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  select full_name into new.requester_name from public.profiles where id = new.requested_by;
  if new.action = 'publisher.create' then
    new.subject_name := nullif(trim(concat_ws(' ', new.payload->>'first_name', new.payload->>'last_name')), '');
  else
    select full_name into new.subject_name from public.profiles where id = new.target_id;
  end if;
  return new;
end $$;

drop trigger if exists snapshot_sensitive_change_names on public.sensitive_change_requests;
create trigger snapshot_sensitive_change_names before insert on public.sensitive_change_requests
for each row execute function public.snapshot_sensitive_change_names();

-- Populate names for requests that still have a matching account.
update public.sensitive_change_requests r
set subject_name = coalesce(r.subject_name, p.full_name)
from public.profiles p where p.id = r.target_id and r.subject_name is null;
update public.sensitive_change_requests r
set requester_name = p.full_name
from public.profiles p where p.id = r.requested_by and r.requester_name is null;
update public.sensitive_change_requests
set subject_name = nullif(trim(concat_ws(' ', payload->>'first_name', payload->>'last_name')), '')
where action = 'publisher.create' and subject_name is null;

create or replace function public.record_workspace_activity()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor uuid := auth.uid();
  actor_label text;
  subject_label text;
  requester_label text;
  resource_label text := tg_table_name;
  action_label text := lower(tg_op);
  rid text;
  row_data jsonb;
begin
  if actor is null then return coalesce(new, old); end if;
  row_data := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  rid := row_data->>'id';
  select full_name into actor_label from public.profiles where id = actor;

  if tg_table_name = 'sensitive_change_requests' then
    -- The account changes use the server's service key. Record the approved
    -- action here, with the reviewer and the subject saved before deletion.
    if tg_op = 'UPDATE' and old.status = new.status then return new; end if;
    if tg_op = 'UPDATE' and new.status not in ('approved','rejected') then return new; end if;
    resource_label := 'profiles';
    rid := row_data->>'target_id';
    subject_label := row_data->>'subject_name';
    requester_label := row_data->>'requester_name';
    if tg_op = 'INSERT' then
      action_label := 'requested ' || coalesce(row_data->>'action', 'account change');
    elsif row_data->>'status' = 'rejected' then
      action_label := 'rejected ' || coalesce(row_data->>'action', 'account change');
    else
      action_label := case row_data->>'action'
        when 'publisher.create' then 'created'
        when 'publisher.edit' then 'updated'
        when 'publisher.delete' then 'deleted'
        when 'publisher.pin' then 'regenerated PIN'
        when 'publisher.group' then 'changed group'
        else 'approved' end;
    end if;
  elsif tg_table_name = 'contacts' then
    subject_label := row_data->>'contact_name';
  elsif tg_table_name = 'profiles' then
    subject_label := row_data->>'full_name';
  elsif tg_table_name in ('territories','groups') then
    subject_label := row_data->>'name';
  elsif tg_table_name = 'visits' then
    select contact_name into subject_label from public.contacts where id = (row_data->>'contact_id')::uuid;
  elsif tg_table_name = 'visit_participants' then
    select c.contact_name into subject_label from public.visits v
    join public.contacts c on c.id = v.contact_id where v.id = (row_data->>'visit_id')::uuid;
  elsif tg_table_name = 'territory_history' then
    select name into subject_label from public.territories where id = (row_data->>'territory_id')::uuid;
  elsif tg_table_name = 'deletion_requests' then
    if tg_op = 'UPDATE' and old.status = new.status then return new; end if;
    select full_name into requester_label from public.profiles where id = (row_data->>'requested_by')::uuid;
    select contact_name into subject_label from public.contacts
      where id::text = row_data->>'record_id' and row_data->>'record_type' = 'contact';
    if subject_label is null then
      select a.subject_name into subject_label from public.activity_log a
        where a.record_id = row_data->>'record_id' and a.subject_name is not null order by a.id desc limit 1;
    end if;
    action_label := case when tg_op = 'INSERT' then 'requested deletion'
      when row_data->>'status' = 'approved' then 'approved deletion'
      when row_data->>'status' = 'rejected' then 'rejected deletion'
      else action_label end;
  end if;

  insert into public.activity_log(actor_id, actor_name, action, resource, record_id, subject_name, requester_name)
  values (actor, actor_label, action_label, resource_label, rid, subject_label, requester_label);
  return coalesce(new, old);
end $$;

-- Existing entries can be enriched only while the referenced record still exists.
update public.activity_log a set subject_name = c.contact_name
from public.contacts c where a.resource = 'contacts' and a.record_id = c.id::text and a.subject_name is null;
update public.activity_log a set subject_name = p.full_name
from public.profiles p where a.resource = 'profiles' and a.record_id = p.id::text and a.subject_name is null;
update public.activity_log a set subject_name = t.name
from public.territories t where a.resource = 'territories' and a.record_id = t.id::text and a.subject_name is null;

notify pgrst, 'reload schema';
