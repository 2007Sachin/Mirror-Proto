alter table public.mirror_prep_rehearsals add column target_id uuid references public.mirror_targets(id) on delete set null;
grant update (target_id) on public.mirror_prep_rehearsals to authenticated;
create policy mirror_prep_rehearsals_owner_update on public.mirror_prep_rehearsals for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (target_id is null or exists (select 1 from public.mirror_targets t where t.id = target_id and t.user_id = (select auth.uid()))));

-- Align storage with the existing API's non-empty-answer validation.
alter table public.mirror_prep_rehearsals drop constraint if exists mirror_prep_rehearsals_first_answer_check;
alter table public.mirror_prep_rehearsals drop constraint if exists mirror_prep_rehearsals_second_answer_check;
alter table public.mirror_prep_rehearsals add constraint mirror_prep_rehearsals_first_answer_check check (char_length(btrim(first_answer)) >= 1 and char_length(first_answer) <= 3000);
alter table public.mirror_prep_rehearsals add constraint mirror_prep_rehearsals_second_answer_check check (char_length(btrim(second_answer)) >= 1 and char_length(second_answer) <= 3000);
notify pgrst, 'reload schema';
