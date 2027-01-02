-- Stampudu: automatic release after the waiting period.
-- A Supabase scheduler (pg_cron) calls POST /api/release every minute through pg_net. That route calls
-- releaseMany() on the contract for payments whose waiting period is over.
--
-- Before running this file, store two secrets in Supabase Vault (Dashboard > Project Settings > Vault);
-- never write them in this file:
--   stampudu_release_url  : the route's full address, for example https://<production-domain>/api/release
--   stampudu_cron_secret  : exactly the same as the CRON_SECRET ENV in Vercel (at least 16 random characters)

create extension if not exists pg_cron;
create extension if not exists pg_net;

create schema if not exists stampudu;

-- A log of each round, so the page can show when the scheduler last ran.
create table if not exists stampudu.release_runs (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  checked integer not null default 0 check (checked >= 0),
  released integer not null default 0 check (released >= 0),
  tx_hash text check (tx_hash is null or tx_hash ~ '^0x[0-9a-f]{64}$'),
  error text
);

create index if not exists release_runs_ran_at_idx on stampudu.release_runs (ran_at desc);

-- No policies: only the service role (the server) can read and write.
alter table stampudu.release_runs enable row level security;
grant usage on schema stampudu to service_role;
grant select, insert, delete on stampudu.release_runs to service_role;

-- Replace an old job with the same name if this file is run again.
select cron.unschedule(jobid) from cron.job where jobname = 'stampudu-auto-release';

select cron.schedule(
  'stampudu-auto-release',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'stampudu_release_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'stampudu_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);

-- Old log rows are cleaned up once a day so the table stays small (kept for 7 days).
select cron.unschedule(jobid) from cron.job where jobname = 'stampudu-clean-release-runs';
select cron.schedule(
  'stampudu-clean-release-runs',
  '17 3 * * *',
  $$ delete from stampudu.release_runs where ran_at < now() - interval '7 days' $$
);
