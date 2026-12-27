-- Stampudu, Checklist 6: penerusan otomatis setelah masa tunggu.
-- Penjadwal di Supabase (pg_cron) memanggil POST /api/release tiap menit lewat pg_net. Route itu memanggil
-- releaseMany() di kontrak untuk pembayaran yang masa tunggunya sudah habis.
--
-- Sebelum menjalankan file ini, simpan dua rahasia di Supabase Vault (Dashboard > Project Settings > Vault),
-- jangan ditulis di file ini:
--   stampudu_release_url  : alamat lengkap route, misalnya https://<domain-produksi>/api/release
--   stampudu_cron_secret  : sama persis dengan ENV CRON_SECRET di Vercel (minimal 16 karakter acak)

create extension if not exists pg_cron;
create extension if not exists pg_net;

create schema if not exists stampudu;

-- Catatan tiap putaran, supaya halaman bisa menunjukkan kapan penjadwal terakhir jalan.
create table if not exists stampudu.release_runs (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  checked integer not null default 0 check (checked >= 0),
  released integer not null default 0 check (released >= 0),
  tx_hash text check (tx_hash is null or tx_hash ~ '^0x[0-9a-f]{64}$'),
  error text
);

create index if not exists release_runs_ran_at_idx on stampudu.release_runs (ran_at desc);

-- Tidak ada policy: hanya service role (server) yang bisa membaca dan menulis.
alter table stampudu.release_runs enable row level security;
grant usage on schema stampudu to service_role;
grant select, insert, delete on stampudu.release_runs to service_role;

-- Ganti jadwal lama dengan nama yang sama kalau file ini dijalankan ulang.
select cron.unschedule(jobid) from cron.job where jobname = 'stampudu-teruskan-otomatis';

select cron.schedule(
  'stampudu-teruskan-otomatis',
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

-- Catatan lama dibersihkan sekali sehari supaya tabel tetap kecil (simpan 7 hari).
select cron.unschedule(jobid) from cron.job where jobname = 'stampudu-bersihkan-catatan-penjadwal';
select cron.schedule(
  'stampudu-bersihkan-catatan-penjadwal',
  '17 3 * * *',
  $$ delete from stampudu.release_runs where ran_at < now() - interval '7 days' $$
);
