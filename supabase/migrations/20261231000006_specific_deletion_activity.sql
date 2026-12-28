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
    rid := row_data->>'record_id';
    resource_label := case row_data->>'record_type' when 'contact' then 'contacts' when 'visit' then 'visits' else 'deletion_requests' end;
    if row_data->>'record_type' = 'contact' then
      select contact_name into subject_label from public.contacts where id::text = rid;
    elsif row_data->>'record_type' = 'visit' then
      select c.contact_name into subject_label from public.visits v
        join public.contacts c on c.id = v.contact_id where v.id::text = rid;
    end if;
    if subject_label is null then
      select a.subject_name into subject_label from public.activity_log a
        where a.record_id = rid and a.subject_name is not null order by a.id desc limit 1;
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


-- Resolve earlier request IDs to the actual person or visit when possible.
update public.activity_log a
set resource = case d.record_type when 'contact' then 'contacts' when 'visit' then 'visits' else a.resource end,
    record_id = d.record_id::text,
    action = case when a.action in ('insert','created') then 'requested deletion' else a.action end,
    subject_name = coalesce(a.subject_name, c.contact_name, vc.contact_name,
      (select old.subject_name from public.activity_log old
       where old.record_id = d.record_id::text and old.subject_name is not null
       order by old.id desc limit 1)),
    requester_name = coalesce(a.requester_name, p.full_name)
from public.deletion_requests d
left join public.contacts c on d.record_type = 'contact' and c.id = d.record_id
left join public.visits v on d.record_type = 'visit' and v.id = d.record_id
left join public.contacts vc on vc.id = v.contact_id
left join public.profiles p on p.id = d.requested_by
where a.resource = 'deletion_requests' and a.record_id = d.id::text
  and d.record_type in ('contact','visit');

notify pgrst, 'reload schema';
