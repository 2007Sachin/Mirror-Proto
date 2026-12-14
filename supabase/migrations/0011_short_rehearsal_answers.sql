alter table public.mirror_prep_rehearsals
  drop constraint if exists mirror_prep_rehearsals_first_answer_check,
  drop constraint if exists mirror_prep_rehearsals_second_answer_check;
alter table public.mirror_prep_rehearsals
  add constraint mirror_prep_rehearsals_first_answer_check check (char_length(btrim(first_answer)) >= 1 and char_length(first_answer) <= 3000),
  add constraint mirror_prep_rehearsals_second_answer_check check (char_length(btrim(second_answer)) >= 1 and char_length(second_answer) <= 3000);
