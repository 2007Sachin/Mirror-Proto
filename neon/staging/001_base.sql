create schema mirror_staging;
set search_path to mirror_staging, pg_catalog;
-- Controlled staging candidate schema, version 001. Review before applying to an empty database.
create table portable_users (id uuid primary key default gen_random_uuid());
create table portable_identities (
  issuer text not null, subject text not null,
  user_id uuid not null references portable_users(id) on delete cascade,
  primary key (issuer, subject)
);
create table portable_interviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references portable_users(id) on delete cascade,
  role text not null, opening_question text not null,
  status text not null default 'in_progress', created_at timestamptz not null default now()
);
create table portable_create_requests (
  user_id uuid not null references portable_users(id) on delete cascade,
  request_key text not null,
  payload jsonb not null,
  interview_id uuid references portable_interviews(id) on delete cascade,
  response jsonb,
  primary key (user_id, request_key)
);
-- For this proof the trusted server resolves identity before calling. Never expose the
-- database or this function directly to callers, or accept user_id from HTTP input.
create function portable_create_interview(p_user uuid, p_key text, p_role text, p_question text)
returns jsonb language plpgsql as $$
declare p jsonb; previous portable_create_requests%rowtype; created portable_interviews%rowtype; result jsonb;
begin
  if p_user is null or not exists (select 1 from portable_users where id=p_user) then raise exception 'identity_not_found'; end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9_-]{16,128}$' or p_role is null or length(btrim(p_role)) not between 1 and 120 or p_question is null or length(btrim(p_question)) not between 8 and 500 then raise exception 'invalid_request'; end if;
  p := jsonb_build_object('v',1,'role',btrim(p_role),'question',btrim(p_question));
  insert into portable_create_requests(user_id,request_key,payload) values(p_user,p_key,p) on conflict do nothing;
  if not found then
    select * into previous from portable_create_requests where user_id=p_user and request_key=p_key;
    if previous.payload is distinct from p then raise exception 'idempotency_conflict'; end if;
    if previous.response is null then raise exception 'request_incomplete'; end if;
    return previous.response;
  end if;
  insert into portable_interviews(user_id,role,opening_question) values(p_user,btrim(p_role),btrim(p_question)) returning * into created;
  result := jsonb_build_object('id',created.id,'role',created.role,'openingQuestion',created.opening_question,'status',created.status,'createdAt',created.created_at);
  update portable_create_requests set interview_id=created.id,response=result where user_id=p_user and request_key=p_key;
  return result;
end $$;
-- Additional columns for the explicitly injected product-route fixture.
alter table portable_interviews add column industry text;
alter table portable_interviews add column asked_questions jsonb;
alter table portable_interviews add column question_cap integer;
create table portable_turns (
 id uuid primary key default gen_random_uuid(), interview_id uuid not null references portable_interviews(id) on delete cascade,
 user_id uuid not null references portable_users(id) on delete cascade,
 question_index integer not null, question text not null, answer text not null,
 transcript_source text not null, created_at timestamptz not null default now(),
 unique(interview_id, question_index)
);
-- Synthetic read-only jobs; ownership is checked inside the write transaction.
create table portable_targets (id uuid primary key, user_id uuid not null references portable_users(id) on delete cascade, company text not null, role text not null, interview_date text, jd text not null default '', status text not null default 'ready', skills jsonb not null default '[]'::jsonb, rounds jsonb not null default '[]'::jsonb, events jsonb not null default '[]'::jsonb, debriefs jsonb not null default '[]'::jsonb, next_step text, created_at timestamptz not null default now());
alter table portable_interviews add column target_id uuid references portable_targets(id) on delete set null;
-- Local proof only: operation record and write share the PostgreSQL transaction.
create table portable_operations (
 user_id uuid not null references portable_users(id) on delete cascade,
 operation text not null, request_key text not null, payload jsonb not null,
 interview_id uuid references portable_interviews(id) on delete cascade,
 response jsonb, primary key(user_id,operation,request_key)
);
create function portable_route_create(p_user uuid,p_workspace text,p_key text,p_role text,p_payload jsonb,p_questions jsonb,p_cap integer,p_target uuid,p_catalog jsonb)
returns jsonb language plpgsql as $$
declare payload jsonb; old portable_operations%rowtype; row portable_interviews%rowtype; result jsonb;
begin
 if not exists(select 1 from portable_users where id=p_user) then raise exception 'identity_not_found'; end if;
 payload:=jsonb_build_object('v',2,'workspace',p_workspace,'request',p_payload);
 if p_target is not null and not exists(select 1 from portable_targets where id=p_target and user_id=p_user) then raise exception 'target_not_found'; end if;
 insert into portable_operations(user_id,operation,request_key,payload) values(p_user,'create',p_key,payload) on conflict do nothing;
 if not found then
   select * into old from portable_operations where user_id=p_user and operation='create' and request_key=p_key;
   if old.payload is distinct from payload then raise exception 'idempotency_conflict'; end if;
   if old.response is null then raise exception 'request_incomplete'; end if;
   return old.response;
 end if;
 insert into portable_interviews(user_id,role,industry,opening_question,asked_questions,question_cap,target_id) values(p_user,p_role,p_payload->>'industry',p_questions->>0,p_questions,p_cap,p_target) returning * into row;
 result:=jsonb_build_object('id',row.id,'workspace',p_workspace,'role',row.role,'industry',row.industry,'status',row.status,'questions',row.asked_questions,'fallbackCatalog',p_catalog,'currentQuestion',row.asked_questions->>0,'pendingFollowUp',false,'nextQuestionIndex',0,'turns','[]'::jsonb,'reflection',null,'createdAt',to_char(row.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'kind','practice','questionCap',row.question_cap,'timeCapSeconds',null,'startedAt',null,'targetId',row.target_id);
 update portable_operations set interview_id=row.id,response=result where user_id=p_user and operation='create' and request_key=p_key;
 return result;
end $$;
create function portable_route_first_turn(p_user uuid,p_key text,p_id uuid,p_answer text,p_next text)
returns jsonb language plpgsql as $$
declare payload jsonb; old portable_operations%rowtype; session portable_interviews%rowtype; t portable_turns%rowtype; result jsonb;
begin
 payload:=jsonb_build_object('v',1,'interviewId',p_id,'questionIndex',0,'answer',p_answer,'transcriptSource','text');
 insert into portable_operations(user_id,operation,request_key,payload) values(p_user,'first_turn',p_key,payload) on conflict do nothing;
 if not found then
   select * into old from portable_operations where user_id=p_user and operation='first_turn' and request_key=p_key;
   if old.payload is distinct from payload then raise exception 'idempotency_conflict'; end if;
   if old.response is null then raise exception 'request_incomplete'; end if;
   return old.response;
 end if;
 select * into session from portable_interviews where id=p_id and user_id=p_user for update;
 if not found then raise exception 'interview_not_found'; end if;
 if session.status <> 'in_progress' or jsonb_array_length(session.asked_questions) <> 1 or exists(select 1 from portable_turns where interview_id=p_id) then raise exception 'stale_turn'; end if;
 insert into portable_turns(user_id,interview_id,question_index,question,answer,transcript_source) values(p_user,p_id,0,session.asked_questions->>0,p_answer,'text') returning * into t;
 update portable_interviews set asked_questions=asked_questions || jsonb_build_array(p_next) where id=p_id and user_id=p_user;
 result:=jsonb_build_object('turn',jsonb_build_object('id',t.id,'questionIndex',0,'question',t.question,'answer',t.answer,'transcriptSource','text','createdAt',to_char(t.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),'nextQuestion',p_next,'nextQuestionIndex',1,'status','in_progress','saved',true,'source','fallback');
 update portable_operations set interview_id=p_id,response=result where user_id=p_user and operation='first_turn' and request_key=p_key;
 return result;
end $$;

create function portable_route_turn(p_user uuid,p_key text,p_id uuid,p_index integer,p_answer text,p_next4 text,p_next5 text)
returns jsonb language plpgsql as $$
declare payload jsonb; old portable_operations%rowtype; session portable_interviews%rowtype; t portable_turns%rowtype; result jsonb; cap integer; next_q text;
begin
 payload:=jsonb_build_object('v',1,'interviewId',p_id,'questionIndex',p_index,'answer',p_answer,'transcriptSource','text');
 insert into portable_operations(user_id,operation,request_key,payload) values(p_user,'turn',p_key,payload) on conflict do nothing;
 if not found then
   select * into old from portable_operations where user_id=p_user and operation='turn' and request_key=p_key;
   if old.payload is distinct from payload then raise exception 'idempotency_conflict'; end if;
   if old.response is null then raise exception 'request_incomplete'; end if;
   return old.response;
 end if;
 select * into session from portable_interviews where id=p_id and user_id=p_user for update;
 if not found then raise exception 'interview_not_found'; end if;
 cap:=coalesce(session.question_cap,4);
 if session.status <> 'in_progress' or p_index < 0 or p_index >= cap or jsonb_array_length(session.asked_questions) < p_index + 1 or (select count(*) from portable_turns where interview_id=p_id) <> p_index then raise exception 'stale_turn'; end if;
 insert into portable_turns(user_id,interview_id,question_index,question,answer,transcript_source) values(p_user,p_id,p_index,session.asked_questions->>p_index,p_answer,'text') returning * into t;
 if p_index < cap-1 then
  if jsonb_array_length(session.asked_questions)>p_index+1 then next_q:=session.asked_questions->>(p_index+1); else next_q:=case when cap=5 then p_next5 else p_next4 end; update portable_interviews set asked_questions=asked_questions || jsonb_build_array(next_q) where id=p_id and user_id=p_user; end if;
 else
  update portable_interviews set status='completed' where id=p_id and user_id=p_user;
 end if;
 result:=jsonb_build_object('turn',jsonb_build_object('id',t.id,'questionIndex',p_index,'question',t.question,'answer',t.answer,'transcriptSource','text','createdAt',to_char(t.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),'nextQuestion',next_q,'nextQuestionIndex',case when p_index=cap-1 then null else p_index+1 end,'status',case when p_index=cap-1 then 'completed' else 'in_progress' end,'saved',true,'source','fallback');
 update portable_operations set interview_id=p_id,response=result where user_id=p_user and operation='turn' and request_key=p_key;
 return result;
end $$;

create table portable_reflections (
 id uuid primary key default gen_random_uuid(), interview_id uuid not null unique references portable_interviews(id) on delete cascade,
 user_id uuid not null references portable_users(id) on delete cascade, role text not null, evidence jsonb not null,
 focus text not null, suggestion text, model text not null, created_at timestamptz not null default now()
);
