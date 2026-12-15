-- Apply as schema owner only after creating a separate NOLOGIN, NOBYPASSRLS role
-- named mirror_staging_runtime. Grant it to a separate restricted LOGIN role out of band.
-- Request context is set by the trusted Worker in the SAME transaction as each query.
set search_path to mirror_staging, pg_catalog;
revoke all on schema mirror_staging from public;
revoke all on all tables in schema mirror_staging from public;
revoke execute on all functions in schema mirror_staging from public;
grant usage on schema mirror_staging to mirror_staging_runtime;
grant select on portable_identities, portable_users, portable_targets, portable_stories to mirror_staging_runtime;
grant select,insert,update on portable_workspaces, portable_profiles, portable_rehearsals, portable_attempts, portable_interviews, portable_turns, portable_reflections, portable_operations to mirror_staging_runtime;
grant execute on function portable_route_create(uuid,text,text,text,jsonb,jsonb,integer,uuid,jsonb), portable_route_turn(uuid,text,uuid,integer,text,text,text) to mirror_staging_runtime;
alter table portable_identities enable row level security;
alter table portable_identities force row level security;
create policy own_identity on portable_identities for select to mirror_staging_runtime using (issuer=current_setting('mirror.issuer',true) and subject=current_setting('mirror.subject',true));
alter table portable_users enable row level security;
alter table portable_users force row level security;
create policy own_user on portable_users for select to mirror_staging_runtime using (id in (select user_id from portable_identities));
do $$ declare t text; begin
 foreach t in array array['portable_targets','portable_stories','portable_workspaces','portable_profiles','portable_rehearsals','portable_attempts','portable_interviews','portable_turns','portable_reflections','portable_operations'] loop
  execute format('alter table %I enable row level security',t);
  execute format('alter table %I force row level security',t);
  execute format('create policy owner_access on %I to mirror_staging_runtime using (user_id in (select user_id from portable_identities)) with check (user_id in (select user_id from portable_identities))',t);
 end loop;
end $$;
