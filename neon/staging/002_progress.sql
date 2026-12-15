set search_path to mirror_staging, pg_catalog;
-- Controlled staging candidate schema, version 002. Review before applying to an empty database.
create table portable_workspaces (user_id uuid primary key references portable_users(id) on delete cascade, created_at timestamptz not null default now());
create table portable_profiles (user_id uuid primary key references portable_users(id) on delete cascade, data jsonb not null, created_at timestamptz not null default now());
create table portable_rehearsals (id uuid primary key, user_id uuid not null references portable_users(id) on delete cascade, data jsonb not null, target_id uuid references portable_targets(id) on delete set null, created_at timestamptz not null default now());
create index portable_rehearsals_owner on portable_rehearsals(user_id,created_at desc);
create table portable_attempts (id uuid primary key default gen_random_uuid(), user_id uuid not null references portable_users(id) on delete cascade, data jsonb not null, created_at timestamptz not null default now());
create index portable_attempts_owner on portable_attempts(user_id,created_at);
create table portable_stories (id uuid primary key default gen_random_uuid(), user_id uuid not null references portable_users(id) on delete cascade, data jsonb not null);
