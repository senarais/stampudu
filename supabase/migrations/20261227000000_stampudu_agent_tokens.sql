-- Stampudu: AI agent tokens for the MCP server. A separate "stampudu" schema in the shared Supabase project.
-- Only the SHA-256 hash of the token is stored, never the token itself.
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

-- No policies: only the service role (the server) can read and write.
alter table stampudu.agent_tokens enable row level security;

grant usage on schema stampudu to service_role;
grant select, insert, update on stampudu.agent_tokens to service_role;
