-- Sideline Dispatch: reporting + blocking for App Store / Google Play safety rules
-- Run once in Supabase > SQL editor. Safe to run again.

create table if not exists public.content_reports (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('user', 'block', 'other')),
  ref text not null,
  reported_user uuid references auth.users(id) on delete cascade,
  reporter uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  unique (kind, ref, reporter)
);
alter table public.content_reports enable row level security;

drop policy if exists cr_insert on public.content_reports;
create policy cr_insert on public.content_reports for insert to authenticated
  with check (reporter = auth.uid());
drop policy if exists cr_admin_read on public.content_reports;
create policy cr_admin_read on public.content_reports for select to authenticated
  using (public.is_admin());
drop policy if exists cr_admin_delete on public.content_reports;
create policy cr_admin_delete on public.content_reports for delete to authenticated
  using (public.is_admin());
grant select, insert, delete on public.content_reports to authenticated;

-- a fan can always read and change their own block list
drop policy if exists blocks_own_read on public.blocks;
create policy blocks_own_read on public.blocks for select to authenticated using (blocker = auth.uid());

-- admin: reported clip comments
create or replace function public.admin_comment_reports()
returns table (comment_id bigint, author text, body text, clip_key text, reports bigint, created_at timestamptz)
language sql security definer set search_path = public as $$
  select c.id::bigint, c.author::text, c.body::text, c.clip_key::text, count(*)::bigint, c.created_at
  from public.clip_comment_reports r
  join public.clip_comments c on c.id = r.comment_id
  where public.is_admin()
  group by c.id, c.author, c.body, c.clip_key, c.created_at
  order by count(*) desc, c.id desc
  limit 100
$$;

create or replace function public.admin_comment_action(cid bigint, act text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  delete from public.clip_comment_reports where comment_id = cid;
  if act = 'delete' then delete from public.clip_comments where id = cid; end if;
end $$;

-- admin: reported and blocked accounts
create or replace function public.admin_user_reports()
returns table (id bigint, kind text, username text, reporter text, reason text, created_at timestamptz)
language sql security definer set search_path = public as $$
  select r.id, r.kind, p.username::text, q.username::text, r.reason, r.created_at
  from public.content_reports r
  left join public.profiles p on p.user_id = r.reported_user
  left join public.profiles q on q.user_id = r.reporter
  where public.is_admin()
  order by r.created_at desc
  limit 200
$$;

revoke all on function public.admin_comment_reports() from public, anon;
revoke all on function public.admin_comment_action(bigint, text) from public, anon;
revoke all on function public.admin_user_reports() from public, anon;
grant execute on function public.admin_comment_reports() to authenticated;
grant execute on function public.admin_comment_action(bigint, text) to authenticated;
grant execute on function public.admin_user_reports() to authenticated;
