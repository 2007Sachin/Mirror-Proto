-- Additive only. Existing account and interview tables are untouched.
-- Roll back the app while leaving this table intact if rehearsals have been saved.
create table if not exists public.mirror_prep_rehearsals (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  requirement text not null check (char_length(btrim(requirement)) >= 8 and char_length(requirement) <= 500),
  question text not null check (char_length(btrim(question)) >= 8 and char_length(question) <= 600),
  first_answer text not null check (char_length(btrim(first_answer)) >= 20 and char_length(first_answer) <= 3000),
  second_answer text not null check (char_length(btrim(second_answer)) >= 20 and char_length(second_answer) <= 3000),
  interview_date date not null check (interview_date between '1900-01-01' and '9999-12-31'),
  role text not null check (char_length(btrim(role)) >= 1 and char_length(role) <= 120),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists mirror_prep_rehearsals_user_created_idx
  on public.mirror_prep_rehearsals (user_id, created_at desc);

alter table public.mirror_prep_rehearsals enable row level security;
revoke all on public.mirror_prep_rehearsals from public, anon, authenticated;
grant select, delete on public.mirror_prep_rehearsals to authenticated;
grant insert (user_id, id, requirement, question, first_answer, second_answer, interview_date, role)
  on public.mirror_prep_rehearsals to authenticated;

drop policy if exists mirror_prep_rehearsals_owner_select on public.mirror_prep_rehearsals;
drop policy if exists mirror_prep_rehearsals_owner_insert on public.mirror_prep_rehearsals;
drop policy if exists mirror_prep_rehearsals_owner_delete on public.mirror_prep_rehearsals;
create policy mirror_prep_rehearsals_owner_select on public.mirror_prep_rehearsals for select to authenticated
  using (user_id = (select auth.uid()));
create policy mirror_prep_rehearsals_owner_insert on public.mirror_prep_rehearsals for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy mirror_prep_rehearsals_owner_delete on public.mirror_prep_rehearsals for delete to authenticated
  using (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
