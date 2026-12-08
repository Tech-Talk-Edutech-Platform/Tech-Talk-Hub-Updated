-- End class: what the tutor ticked as covered in the class (the lesson's
-- activities and the standard checklist), saved as the labels they saw.
alter table public.classroom_sessions
  add column if not exists covered text[];

comment on column public.classroom_sessions.covered is
  'End class checklist: what was covered, as the labels the tutor ticked.';
