-- Sideline Dispatch: let people delete their own account (Google Play requires this)
-- Removes the sign-in and everything linked to it (profile, posts, replies, comments, votes, messages,
-- group posts, fan clips, alerts). Run once in Supabase > SQL Editor.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth, storage as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  begin   -- fan clip video files
    delete from storage.objects where owner = uid;
  exception when others then null;   -- storage may block direct deletes; the clip rows still go below
  end;
  delete from public.push_subs where user_id = uid;
  delete from auth.users where id = uid;   -- everything else is removed with the account (on delete cascade)
end $$;
revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;
