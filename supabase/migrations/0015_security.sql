-- Security hardening (docs/SECURITY-PLAN.md): length limits on text, a photo row that points only at
-- its own record's files, a deleted record's flags left alone, and the call count behind the
-- admin-users function's rate limit.
--
-- Not here: "force row level security". The audit trigger and the database functions run as the
-- table owner on purpose, to write the audit log and the columns nobody may write directly, and
-- forcing the policies on the owner would stop them. Signed-in people never act as the owner.

-- ---------------------------------------------------------------------------
-- Length limits (item 7)
-- ---------------------------------------------------------------------------
-- Far above anything in the RAED data (the longest beneficiary is 83 characters), so they only stop
-- text pasted or sent by mistake or on purpose. Checked on what's already there: a migration that
-- meets a longer value stops, and nothing is changed.

alter table public.interventions
  add constraint interventions_title_length check (char_length(title) <= 500),
  add constraint interventions_fund_source_length check (char_length(fund_source) <= 500),
  add constraint interventions_beneficiary_length check (char_length(beneficiary) <= 500),
  add constraint interventions_barangay_raw_length check (char_length(barangay_raw) <= 500),
  add constraint interventions_remarks_length check (char_length(remarks) <= 4000),
  add constraint interventions_attributes_size check (pg_column_size(attributes) <= 50000);

alter table public.status_history
  add constraint status_history_remarks_length check (char_length(remarks) <= 4000),
  add constraint status_history_source_note_length check (char_length(source_note) <= 500);

alter table public.intervention_photos
  add constraint intervention_photos_caption_length check (char_length(caption) <= 1000),
  add constraint intervention_photos_storage_path_length check (char_length(storage_path) <= 200);

alter table public.profiles
  add constraint profiles_full_name_length check (char_length(full_name) <= 200);

alter table public.saved_views
  add constraint saved_views_name_length check (char_length(name) <= 200),
  add constraint saved_views_config_size check (pg_column_size(config) <= 100000);

alter table public.qa_dismissals
  add constraint qa_dismissals_reason_length check (char_length(reason) <= 1000);

do $$
declare
  table_name text;
begin
  foreach table_name in array array['programs', 'category_groups', 'statuses', 'beneficiary_types', 'location_bases', 'categories'] loop
    execute format('alter table public.%I add constraint %I check (char_length(name) <= 200)', table_name, table_name || '_name_length');
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- A photo row points at its own record's files (item 16)
-- ---------------------------------------------------------------------------
-- save_intervention and set_status already check this. A direct insert, which the grants allow
-- editors, didn't, so an Encoder could attach another record's photo.

drop policy "editors add photos" on public.intervention_photos;
create policy "editors add photos" on public.intervention_photos
  for insert to authenticated with check (
    (select public.current_user_role()) in ('admin', 'encoder')
    and starts_with(storage_path, intervention_id::text || '/')
  );

-- ---------------------------------------------------------------------------
-- A deleted record's flags stay as they are
-- ---------------------------------------------------------------------------

create or replace function public.undismiss_flag(p_id uuid, p_flag text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform public.require_editor();
  if not exists (select 1 from public.interventions where id = p_id and deleted_at is null) then
    raise exception 'That record was deleted, so its flags can''t change.' using errcode = 'check_violation';
  end if;
  perform set_config('app.audit_context', jsonb_build_object('kind', 'dismiss')::text, true);
  delete from public.qa_dismissals where intervention_id = p_id and flag = p_flag;
  if not found then
    raise exception 'That flag isn''t dismissed any more.' using errcode = 'check_violation';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Calls to the admin-users function (item 11)
-- ---------------------------------------------------------------------------
-- One row per call, kept 30 days. It's both the rate limit and a record of which Admin asked for
-- what, including each sign-in link handed back to the browser (action "invite:link" or
-- "new_link:link"). The link itself is never stored.

create table public.function_calls (
  id          bigint generated always as identity primary key,
  caller      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  function    text not null check (char_length(function) <= 40),
  action      text not null check (char_length(action) <= 60),
  called_at   timestamptz not null default now()
);

create index function_calls_caller_idx on public.function_calls (caller, called_at desc);

grant select on public.function_calls to authenticated;
alter table public.function_calls enable row level security;
create policy "admins read function calls" on public.function_calls
  for select to authenticated using ((select public.current_user_role()) = 'admin');

-- Counts the call and says whether it may go ahead: at most 60 a minute per Admin.
create function public.note_function_call(p_function text, p_action text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  recent integer;
begin
  perform public.require_admin();
  delete from public.function_calls where called_at < now() - interval '30 days';
  select count(*) into recent from public.function_calls
    where caller = auth.uid() and called_at > now() - interval '1 minute';
  if recent >= 60 then
    return false;
  end if;
  insert into public.function_calls (caller, function, action)
    values (auth.uid(), left(coalesce(p_function, ''), 40), left(coalesce(p_action, ''), 60));
  return true;
end;
$$;

revoke all on function public.note_function_call(text, text) from public, anon;
grant execute on function public.note_function_call(text, text) to authenticated;
