-- Sideline Dispatch: push alerts (score alerts, replies, messages)
-- Run once in Supabase > SQL Editor. Safe to run again.
-- Only the "push" Edge Function (service role) can read these tables; visitors use the functions below.

create extension if not exists pgcrypto;
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- one row of settings: the web-push key pair (made by the function on first use) and the key the timer uses
create table if not exists public.push_config (
  id int primary key default 1 check (id = 1),
  vapid_public text,
  vapid_private jsonb,
  cron_key text not null default encode(gen_random_bytes(24), 'hex')
);
insert into public.push_config (id) values (1) on conflict do nothing;
alter table public.push_config enable row level security;

-- every phone / browser that turned alerts on
create table if not exists public.push_subs (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('web', 'fcm', 'apns')),
  token text not null unique check (char_length(token) between 10 and 1000),
  sub jsonb,                                  -- web push keys
  user_id uuid references auth.users(id) on delete cascade,
  leagues text[],                             -- null = every sport
  prefs jsonb not null default '{"final": true, "start": false, "social": true}',
  fails int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs (user_id);
alter table public.push_subs enable row level security;

-- what each game looked like last time we checked (so we only alert on changes)
create table if not exists public.push_games (
  id text primary key,
  league text,
  state text,
  updated_at timestamptz not null default now()
);
alter table public.push_games enable row level security;

-- where we left off reading new replies, comments and messages
create table if not exists public.push_cursor (
  name text primary key,
  last_id bigint not null default 0
);
alter table public.push_cursor enable row level security;
insert into public.push_cursor (name, last_id) values
  ('takes', coalesce((select max(id) from public.takes), 0)),
  ('clip_comments', coalesce((select max(id) from public.clip_comments), 0)),
  ('messages', coalesce((select max(id) from public.messages), 0))
on conflict do nothing;

-- turn alerts on / change what you get (works signed in or not; signed in also gets replies + messages)
create or replace function public.save_push_sub(p_kind text, p_token text, p_sub jsonb, p_leagues text[], p_prefs jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('web', 'fcm', 'apns') or p_token is null or char_length(p_token) not between 10 and 1000 then
    raise exception 'bad subscription';
  end if;
  if p_leagues is not null and array_length(p_leagues, 1) > 40 then raise exception 'too many leagues'; end if;
  insert into public.push_subs (kind, token, sub, user_id, leagues, prefs)
  values (p_kind, p_token, p_sub, auth.uid(), p_leagues,
          jsonb_build_object('final', coalesce((p_prefs->>'final')::boolean, true),
                             'start', coalesce((p_prefs->>'start')::boolean, false),
                             'social', coalesce((p_prefs->>'social')::boolean, true)))
  on conflict (token) do update set
    kind = excluded.kind, sub = excluded.sub, leagues = excluded.leagues, prefs = excluded.prefs,
    user_id = coalesce(auth.uid(), public.push_subs.user_id), fails = 0, updated_at = now();
end $$;

create or replace function public.get_push_sub(p_token text)
returns table (leagues text[], prefs jsonb) language sql stable security definer set search_path = public as $$
  select leagues, prefs from public.push_subs where token = p_token;
$$;

create or replace function public.remove_push_sub(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_subs where token = p_token;
$$;

-- when someone signs out, stop sending their replies/messages to this phone (score alerts keep working)
create or replace function public.forget_push_user(p_token text)
returns void language sql security definer set search_path = public as $$
  update public.push_subs set user_id = null where token = p_token;
$$;

revoke all on function public.save_push_sub(text, text, jsonb, text[], jsonb) from public;
revoke all on function public.get_push_sub(text) from public;
revoke all on function public.remove_push_sub(text) from public;
revoke all on function public.forget_push_user(text) from public;
grant execute on function public.save_push_sub(text, text, jsonb, text[], jsonb) to anon, authenticated;
grant execute on function public.get_push_sub(text) to anon, authenticated;
grant execute on function public.remove_push_sub(text) to anon, authenticated;
grant execute on function public.forget_push_user(text) to anon, authenticated;

-- the timer: every minute, ask the push function to check scores and new replies/messages
select cron.unschedule('push-tick') where exists (select 1 from cron.job where jobname = 'push-tick');
select cron.schedule('push-tick', '* * * * *', $cron$
  select net.http_post(
    url := 'https://pjreellfibsvcnksstnr.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('action', 'tick', 'key', (select cron_key from public.push_config where id = 1)),
    timeout_milliseconds := 55000
  );
$cron$);

-- the push function (service role) needs to read these (this project doesn't grant service_role by default)
grant select, insert, update, delete on public.push_config, public.push_subs, public.push_games, public.push_cursor to service_role;
grant select on public.takes, public.clip_comments, public.clips, public.messages, public.conversation_members, public.conversations, public.profiles to service_role;
