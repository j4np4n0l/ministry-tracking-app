create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('feature', 'bug')),
  title text not null check (length(trim(title)) between 1 and 160),
  details text not null check (length(trim(details)) between 1 and 10000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_feedback_author_idx on public.app_feedback(author_id, created_at desc);
alter table public.app_feedback enable row level security;
revoke all on public.app_feedback from anon, authenticated;
grant select, insert on public.app_feedback to authenticated;
drop policy if exists feedback_read on public.app_feedback;
create policy feedback_read on public.app_feedback for select to authenticated
using ((select public.is_active_publisher()) and (author_id = (select auth.uid()) or (select public.is_admin())));
drop policy if exists feedback_create on public.app_feedback;
create policy feedback_create on public.app_feedback for insert to authenticated
with check ((select public.is_active_publisher()) and author_id = (select auth.uid()) and status = 'open');

create or replace function public.update_feedback_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare item public.app_feedback;
begin
  if not public.is_active_publisher() or not public.is_admin() then
    raise exception 'Active elder required' using errcode = '42501';
  end if;
  if p_status not in ('open','reviewing','resolved','closed') or p_status is null then
    raise exception 'Invalid status';
  end if;
  update public.app_feedback set status = p_status, updated_at = now()
    where id = p_id returning * into item;
  if not found then raise exception 'Feedback not found'; end if;
  if item.author_id is not null then
    insert into public.user_notifications(recipient_id, title, message, href)
    values(item.author_id, 'Feedback Status Updated', item.title || ' · ' || p_status, '/feedback');
  end if;
end $$;
revoke all on function public.update_feedback_status(uuid, text) from public, anon;
grant execute on function public.update_feedback_status(uuid, text) to authenticated;
notify pgrst, 'reload schema';
