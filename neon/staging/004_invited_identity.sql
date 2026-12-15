-- Candidate staging migration; review before use. Invites are populated by a separate admin, not by the runtime.
set search_path to mirror_staging,pg_catalog;
alter table portable_identities alter constraint portable_identities_user_id_fkey deferrable initially deferred;
create table portable_invites (issuer text not null, subject text not null, primary key(issuer,subject));
revoke all on portable_invites from public;
grant select on portable_invites to mirror_staging_runtime;
alter table portable_invites enable row level security;
alter table portable_invites force row level security;
create policy own_invite on portable_invites for select to mirror_staging_runtime using (issuer=current_setting('mirror.issuer',true) and subject=current_setting('mirror.subject',true));
grant insert on portable_identities,portable_users to mirror_staging_runtime;
create policy insert_own_identity on portable_identities for insert to mirror_staging_runtime with check (
 issuer=current_setting('mirror.issuer',true) and subject=current_setting('mirror.subject',true)
 and exists(select 1 from portable_invites where issuer=current_setting('mirror.issuer',true) and subject=current_setting('mirror.subject',true))
);
create policy insert_own_user on portable_users for insert to mirror_staging_runtime with check (id in (select user_id from portable_identities));
-- No arbitrary identity parameters: context must be set only from the already verified JWT by the app.
create function portable_provision_identity() returns uuid language plpgsql set search_path=mirror_staging,pg_catalog as $$
declare v_issuer text:=current_setting('mirror.issuer',true); v_subject text:=current_setting('mirror.subject',true); v_id uuid; inserted uuid;
begin
 if coalesce(v_issuer,'')='' or coalesce(v_subject,'')='' or length(v_issuer)>512 or length(v_subject)>256 then raise exception 'identity_unavailable'; end if;
 select user_id into v_id from portable_identities where issuer=v_issuer and subject=v_subject;
 if found then return v_id; end if;
 if not exists(select 1 from portable_invites where issuer=v_issuer and subject=v_subject) then raise exception 'identity_unavailable'; end if;
 v_id:=gen_random_uuid();
 insert into portable_identities(issuer,subject,user_id) values(v_issuer,v_subject,v_id) on conflict(issuer,subject) do nothing returning user_id into inserted;
 if inserted is not null then insert into portable_users(id) values(inserted); return inserted; end if;
 select user_id into v_id from portable_identities where issuer=v_issuer and subject=v_subject;
 if v_id is null then raise exception 'identity_unavailable'; end if;
 return v_id;
end $$;
revoke all on function portable_provision_identity() from public;
grant execute on function portable_provision_identity() to mirror_staging_runtime;
