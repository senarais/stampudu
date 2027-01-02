-- Stampudu: token AI agent untuk server MCP. Schema terpisah "stampudu" di project Supabase bersama.
-- Yang disimpan hanya hash SHA-256 token, bukan tokennya.
create schema if not exists stampudu;

create table if not exists stampudu.agent_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  mandate_id numeric(78, 0) not null check (mandate_id > 0),
  owner text not null check (owner ~ '^0x[0-9a-f]{40}$'),
  label text not null default 'Agent',
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists agent_tokens_owner_idx on stampudu.agent_tokens (owner);

-- Tidak ada policy: hanya service role (server) yang bisa membaca dan menulis.
alter table stampudu.agent_tokens enable row level security;

grant usage on schema stampudu to service_role;
grant select, insert, update on stampudu.agent_tokens to service_role;
