-- Web push for the installable Boss of Clean app (PR: feat/web-push).
--
-- 1. push_subscriptions: one row per browser/device that turned on phone
--    notifications. Written ONLY by server routes using the service role
--    (/api/push/subscribe). Users can read and delete their own rows; there
--    are no insert/update policies, so the anon/authenticated roles cannot write.
-- 2. notification_preferences.push_enabled: master switch for phone pushes;
--    notification_logs checks widened to accept channel 'push' / provider 'web-push'.
-- 3. A trigger on public.notifications: every new in-app notification (new
--    lead, new message, quote accepted, admin note, ...) asks the site to send
--    a push. The trigger sends only the notification id; the site re-reads the
--    row with the service role, so a forged call can never push arbitrary text.
--
-- The trigger is a no-op until BOTH Vault secrets exist, so applying this
-- migration changes nothing until push is configured:
--   select vault.create_secret('https://bossofclean.com/api/push/dispatch', 'push_dispatch_url');
--   select vault.create_secret('<same value as PUSH_WEBHOOK_SECRET in Netlify>', 'push_webhook_secret');

-- ---------------------------------------------------------------------------
-- 1. push_subscriptions
-- ---------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count integer not null default 0
);

create index if not exists push_subscriptions_user_id_idx
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

-- Deny by default; grant only own-row read and delete.
revoke all on public.push_subscriptions from anon;
revoke insert, update on public.push_subscriptions from authenticated;
grant select, delete on public.push_subscriptions to authenticated;

drop policy if exists "push_subscriptions: owner reads" on public.push_subscriptions;
create policy "push_subscriptions: owner reads"
  on public.push_subscriptions for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "push_subscriptions: owner deletes" on public.push_subscriptions;
create policy "push_subscriptions: owner deletes"
  on public.push_subscriptions for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 2. Preference switch (missing prefs row = push allowed)
-- ---------------------------------------------------------------------------
alter table public.notification_preferences
  add column if not exists push_enabled boolean not null default true;

-- ---------------------------------------------------------------------------
-- 2b. notification_logs: allow the push channel and provider
-- ---------------------------------------------------------------------------
alter table public.notification_logs
  drop constraint if exists notification_logs_recipient_channel_check;
alter table public.notification_logs
  add constraint notification_logs_recipient_channel_check
  check (recipient_channel = any (array['sms'::text, 'email'::text, 'push'::text]));

alter table public.notification_logs
  drop constraint if exists notification_logs_provider_check;
alter table public.notification_logs
  add constraint notification_logs_provider_check
  check (provider = any (array['twilio'::text, 'resend'::text, 'web-push'::text]));

-- ---------------------------------------------------------------------------
-- 3. Trigger: notifications INSERT -> POST /api/push/dispatch (async, pg_net)
-- ---------------------------------------------------------------------------
create or replace function public.dispatch_push_for_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'push_dispatch_url' limit 1;
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'push_webhook_secret' limit 1;

  -- Not configured yet: do nothing.
  if v_url is null or v_secret is null then
    return new;
  end if;

  -- Async HTTP call; never blocks or fails the insert.
  begin
    perform net.http_post(
      url := v_url,
      body := jsonb_build_object('notification_id', new.id),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-secret', v_secret
      ),
      timeout_milliseconds := 5000
    );
  exception when others then
    raise warning 'dispatch_push_for_notification: %', sqlerrm;
  end;

  return new;
end;
$$;

revoke all on function public.dispatch_push_for_notification() from public, anon, authenticated;

drop trigger if exists notifications_dispatch_push on public.notifications;
create trigger notifications_dispatch_push
  after insert on public.notifications
  for each row execute function public.dispatch_push_for_notification();
