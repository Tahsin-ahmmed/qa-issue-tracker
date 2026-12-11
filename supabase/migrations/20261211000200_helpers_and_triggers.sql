-- =============================================================================
-- Access helpers, integrity guards, audit history and notification triggers.
--
-- All SECURITY DEFINER functions pin search_path to '' and fully qualify every
-- object. EXECUTE grants are tightened in 20261211000400_security.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Access helpers (SECURITY DEFINER so RLS policies can call them without
-- recursing into the policies of the tables they read).
-- -----------------------------------------------------------------------------
create or replace function public.current_org_role(p_org uuid)
returns public.org_role
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.memberships m
  where m.organization_id = p_org and m.user_id = (select auth.uid());
$$;

create or replace function public.is_org_member(p_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_org and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_org_admin(p_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.role = 'admin'
  );
$$;

-- Role of an arbitrary user inside a project, or NULL when that user cannot
-- access the project (not an org member, or members_only and not listed).
create or replace function public.user_project_role(p_project uuid, p_user uuid)
returns public.org_role
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.projects p
  join public.memberships m
    on m.organization_id = p.organization_id and m.user_id = p_user
  where p.id = p_project
    and (
      m.role = 'admin'
      or not p.members_only
      or exists (
        select 1 from public.project_members pm
        where pm.project_id = p.id and pm.user_id = p_user
      )
    );
$$;

create or replace function public.project_role(p_project uuid)
returns public.org_role
language sql stable security definer set search_path = ''
as $$
  select public.user_project_role(p_project, (select auth.uid()));
$$;

create or replace function public.can_access_project(p_project uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.project_role(p_project) is not null;
$$;

create or replace function public.is_project_admin(p_project uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.project_role(p_project) = 'admin';
$$;

-- Can the caller see this profile? (self, or shares an organization)
create or replace function public.shares_org_with(p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_user = (select auth.uid()) or exists (
    select 1
    from public.memberships mine
    join public.memberships theirs on theirs.organization_id = mine.organization_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = p_user
  );
$$;

-- Can the caller edit the issue's fields? Admin/QA: any accessible issue.
-- Developers: only issues they reported or are assigned to.
create or replace function public.can_edit_issue(p_issue uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.issues i
    where i.id = p_issue
      and i.archived_at is null
      and (
        public.project_role(i.project_id) in ('admin', 'qa')
        or (public.project_role(i.project_id) = 'developer'
            and (select auth.uid()) in (i.assignee_id, i.reporter_id))
      )
  );
$$;

-- -----------------------------------------------------------------------------
-- Generic updated_at trigger
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.organizations
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.memberships
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.projects
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.workflow_stages
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.labels
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.issues
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.comments
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Auth integration: profile creation and invitation acceptance
-- -----------------------------------------------------------------------------

-- Converts pending invitations for a *confirmed* email into memberships.
create or replace function public.claim_invitations(p_user uuid, p_email text)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer := 0;
  v_inv record;
begin
  for v_inv in
    select * from public.invitations
    where email = lower(btrim(p_email)) and accepted_at is null
    for update
  loop
    insert into public.memberships (organization_id, user_id, role)
    values (v_inv.organization_id, p_user, v_inv.role)
    on conflict (organization_id, user_id) do nothing;
    update public.invitations set accepted_at = now() where id = v_inv.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120)
  )
  on conflict (id) do nothing;

  -- Only a confirmed email may claim invitations (prevents claiming an invite
  -- by signing up with someone else's unverified address).
  if new.email is not null and new.email_confirmed_at is not null then
    perform public.claim_invitations(new.id, new.email);
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_updated()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = coalesce(new.email, '') where id = new.id;
  end if;
  if new.email is not null and new.email_confirmed_at is not null
     and (old.email_confirmed_at is null or new.email is distinct from old.email) then
    perform public.claim_invitations(new.id, new.email);
  end if;
  return new;
end;
$$;

create trigger on_auth_user_updated
  after update of email, email_confirmed_at on auth.users
  for each row execute function public.handle_user_updated();

-- -----------------------------------------------------------------------------
-- Membership guards
-- -----------------------------------------------------------------------------

-- An organization must never be left without an administrator. Skipped when the
-- organization itself is being deleted (cascade) and for non-user contexts
-- (service role maintenance, auth user deletion).
create or replace function public.guard_last_admin()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin') then
    if exists (select 1 from public.organizations o where o.id = old.organization_id)
       and not exists (
         select 1 from public.memberships m
         where m.organization_id = old.organization_id
           and m.role = 'admin'
           and m.user_id <> old.user_id
       ) then
      raise exception 'An organization must keep at least one admin'
        using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger guard_last_admin
  before update of role or delete on public.memberships
  for each row execute function public.guard_last_admin();

-- When someone leaves an organization, unassign their issues there.
create or replace function public.handle_membership_removed()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.issues
     set assignee_id = null
   where organization_id = old.organization_id
     and assignee_id = old.user_id;
  return old;
end;
$$;

create trigger handle_membership_removed
  after delete on public.memberships
  for each row execute function public.handle_membership_removed();

-- -----------------------------------------------------------------------------
-- Project bootstrap: default workflow and labels for every new project
-- -----------------------------------------------------------------------------
create or replace function public.seed_project_defaults()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  s_reported uuid; s_assigned uuid; s_dev uuid; s_ready uuid;
  s_testing uuid; s_failed uuid; s_passed uuid; s_closed uuid;
begin
  insert into public.workflow_stages (project_id, name, color, position, category, is_initial)
    values (new.id, 'Reported', '#64748b', 0, 'open', true) returning id into s_reported;
  insert into public.workflow_stages (project_id, name, color, position, category)
    values (new.id, 'Assigned', '#6366f1', 1, 'open') returning id into s_assigned;
  insert into public.workflow_stages (project_id, name, color, position, category)
    values (new.id, 'In Development', '#3b82f6', 2, 'in_progress') returning id into s_dev;
  insert into public.workflow_stages (project_id, name, color, position, category, is_qa_queue)
    values (new.id, 'Ready for QA', '#06b6d4', 3, 'in_progress', true) returning id into s_ready;
  insert into public.workflow_stages (project_id, name, color, position, category, is_qa_queue)
    values (new.id, 'QA Testing', '#8b5cf6', 4, 'in_progress', true) returning id into s_testing;
  insert into public.workflow_stages (project_id, name, color, position, category, qa_outcome)
    values (new.id, 'QA Failed', '#ef4444', 5, 'in_progress', 'failed') returning id into s_failed;
  insert into public.workflow_stages (project_id, name, color, position, category, qa_outcome)
    values (new.id, 'QA Passed', '#22c55e', 6, 'done', 'passed') returning id into s_passed;
  insert into public.workflow_stages (project_id, name, color, position, category, is_terminal)
    values (new.id, 'Closed', '#0f766e', 7, 'done', true) returning id into s_closed;

  insert into public.workflow_transitions (project_id, from_stage_id, to_stage_id, allowed_roles, requires_comment) values
    (new.id, s_reported, s_assigned, '{admin,qa,developer}', false),
    (new.id, s_assigned, s_dev,      '{admin,qa,developer}', false),
    (new.id, s_dev,      s_ready,    '{admin,qa,developer}', false),
    (new.id, s_ready,    s_testing,  '{admin,qa}',           false),
    (new.id, s_testing,  s_passed,   '{admin,qa}',           false),
    (new.id, s_testing,  s_failed,   '{admin,qa}',           true),
    (new.id, s_failed,   s_dev,      '{admin,qa,developer}', false),
    (new.id, s_passed,   s_closed,   '{admin,qa}',           false),
    (new.id, s_closed,   s_reported, '{admin,qa}',           true);

  insert into public.labels (project_id, name, color) values
    (new.id, 'UI', '#3b82f6'),
    (new.id, 'Functional', '#8b5cf6'),
    (new.id, 'Performance', '#f59e0b'),
    (new.id, 'Security', '#ef4444'),
    (new.id, 'Regression', '#ec4899'),
    (new.id, 'Crash', '#b91c1c');
  return new;
end;
$$;

create trigger seed_project_defaults
  after insert on public.projects
  for each row execute function public.seed_project_defaults();

-- Every project must keep exactly one initial stage.
create or replace function public.guard_initial_stage()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_initial and exists (select 1 from public.projects p where p.id = old.project_id) then
      raise exception 'The initial stage cannot be deleted. Make another stage initial first.'
        using errcode = 'P0001';
    end if;
    if exists (select 1 from public.issues i where i.stage_id = old.id) then
      raise exception 'This stage still contains issues. Move them to another stage first.'
        using errcode = 'P0001';
    end if;
    return old;
  end if;
  return new;
end;
$$;

create trigger guard_initial_stage
  before delete on public.workflow_stages
  for each row execute function public.guard_initial_stage();

-- -----------------------------------------------------------------------------
-- Issue integrity
-- -----------------------------------------------------------------------------
create or replace function public.validate_issue()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.project_id <> old.project_id
       or new.organization_id <> old.organization_id
       or new.number <> old.number then
      raise exception 'Issue project and number are immutable' using errcode = 'P0001';
    end if;
    new.reporter_id := old.reporter_id;
    new.created_at := old.created_at;
  end if;

  new.title := btrim(new.title);

  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
     and public.user_project_role(new.project_id, new.assignee_id) is null then
    raise exception 'The assignee must be a member with access to this project'
      using errcode = 'P0001';
  end if;

  if tg_op = 'INSERT' and new.reporter_id is not null
     and public.user_project_role(new.project_id, new.reporter_id) is null then
    raise exception 'The reporter must be a member with access to this project'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger validate_issue
  before insert or update on public.issues
  for each row execute function public.validate_issue();

-- -----------------------------------------------------------------------------
-- Audit history (append-only)
-- -----------------------------------------------------------------------------
create or replace function public.write_history(
  p_issue uuid, p_action text, p_field text, p_old text, p_new text, p_meta jsonb default '{}'::jsonb
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_project uuid;
  v_org uuid;
begin
  select project_id, organization_id into v_project, v_org from public.issues where id = p_issue;
  if v_project is null then
    return; -- issue being deleted; nothing to record
  end if;
  insert into public.issue_history (issue_id, project_id, organization_id, actor_id, action, field, old_value, new_value, metadata)
  values (p_issue, v_project, v_org, (select auth.uid()), p_action, p_field,
          left(p_old, 4000), left(p_new, 4000), coalesce(p_meta, '{}'::jsonb));
end;
$$;

create or replace function public.log_issue_changes()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old_stage public.workflow_stages;
  v_new_stage public.workflow_stages;
  v_action text;
  v_reason text;
begin
  if tg_op = 'INSERT' then
    perform public.write_history(new.id, 'created', null, null, new.title,
      jsonb_build_object('priority', new.priority, 'severity', new.severity));
    if new.assignee_id is not null then
      perform public.write_history(new.id, 'assignee_changed', 'assignee_id', null, new.assignee_id::text, '{}'::jsonb);
    end if;
    return new;
  end if;

  if new.title is distinct from old.title then
    perform public.write_history(new.id, 'title_changed', 'title', old.title, new.title);
  end if;
  if new.description is distinct from old.description then
    perform public.write_history(new.id, 'description_changed', 'description', old.description, new.description);
  end if;
  if new.priority is distinct from old.priority then
    perform public.write_history(new.id, 'priority_changed', 'priority', old.priority::text, new.priority::text);
  end if;
  if new.severity is distinct from old.severity then
    perform public.write_history(new.id, 'severity_changed', 'severity', old.severity::text, new.severity::text);
  end if;
  if new.assignee_id is distinct from old.assignee_id then
    perform public.write_history(new.id, 'assignee_changed', 'assignee_id', old.assignee_id::text, new.assignee_id::text);
  end if;
  if new.steps_to_reproduce is distinct from old.steps_to_reproduce then
    perform public.write_history(new.id, 'field_changed', 'steps_to_reproduce', old.steps_to_reproduce, new.steps_to_reproduce);
  end if;
  if new.expected_result is distinct from old.expected_result then
    perform public.write_history(new.id, 'field_changed', 'expected_result', old.expected_result, new.expected_result);
  end if;
  if new.actual_result is distinct from old.actual_result then
    perform public.write_history(new.id, 'field_changed', 'actual_result', old.actual_result, new.actual_result);
  end if;
  if new.environment is distinct from old.environment then
    perform public.write_history(new.id, 'field_changed', 'environment', old.environment, new.environment);
  end if;
  if new.found_in_version is distinct from old.found_in_version then
    perform public.write_history(new.id, 'field_changed', 'found_in_version', old.found_in_version, new.found_in_version);
  end if;
  if new.fixed_in_version is distinct from old.fixed_in_version then
    perform public.write_history(new.id, 'field_changed', 'fixed_in_version', old.fixed_in_version, new.fixed_in_version);
  end if;
  if new.due_date is distinct from old.due_date then
    perform public.write_history(new.id, 'field_changed', 'due_date', old.due_date::text, new.due_date::text);
  end if;

  if new.stage_id is distinct from old.stage_id then
    select * into v_old_stage from public.workflow_stages where id = old.stage_id;
    select * into v_new_stage from public.workflow_stages where id = new.stage_id;
    v_reason := nullif(current_setting('app.transition_reason', true), '');
    v_action := case
      when v_new_stage.qa_outcome = 'passed' then 'qa_passed'
      when v_new_stage.qa_outcome = 'failed' then 'qa_failed'
      when v_old_stage.category = 'done' and v_new_stage.category <> 'done' then 'reopened'
      else 'stage_changed'
    end;
    perform public.write_history(new.id, v_action, 'stage_id', v_old_stage.name, v_new_stage.name,
      jsonb_build_object(
        'from_stage_id', old.stage_id,
        'to_stage_id', new.stage_id,
        'from_category', v_old_stage.category,
        'to_category', v_new_stage.category,
        'reason', v_reason));
  end if;

  if new.archived_at is distinct from old.archived_at then
    if new.archived_at is not null then
      perform public.write_history(new.id, 'archived', 'archived_at', null, new.archived_at::text);
    else
      perform public.write_history(new.id, 'restored', 'archived_at', old.archived_at::text, null);
    end if;
  end if;
  return new;
end;
$$;

create trigger log_issue_changes
  after insert or update on public.issues
  for each row execute function public.log_issue_changes();

-- Labels
create or replace function public.log_issue_label_changes()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
begin
  if tg_op = 'INSERT' then
    select name into v_name from public.labels where id = new.label_id;
    perform public.write_history(new.issue_id, 'label_added', 'label', null, v_name,
      jsonb_build_object('label_id', new.label_id));
    return new;
  end if;
  select name into v_name from public.labels where id = old.label_id;
  if v_name is not null then -- skip when the label itself is being deleted
    perform public.write_history(old.issue_id, 'label_removed', 'label', v_name, null,
      jsonb_build_object('label_id', old.label_id));
  end if;
  return old;
end;
$$;

create trigger log_issue_label_changes
  after insert or delete on public.issue_labels
  for each row execute function public.log_issue_label_changes();

-- Attachments: fill trusted columns, validate storage path, log.
create or replace function public.prepare_attachment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_issue public.issues;
begin
  select * into v_issue from public.issues where id = new.issue_id;
  if v_issue.id is null then
    raise exception 'Issue not found' using errcode = 'P0001';
  end if;
  new.project_id := v_issue.project_id;
  new.organization_id := v_issue.organization_id;
  new.uploaded_by := (select auth.uid());
  new.created_at := now();
  if new.kind = 'file' then
    -- organization-id/project-id/issue-id/filename
    if new.storage_path is null
       or new.storage_path not like (v_issue.organization_id::text || '/' || v_issue.project_id::text || '/' || v_issue.id::text || '/%')
       or new.storage_path !~ '/[A-Za-z0-9._-]{1,200}$'
       or new.storage_path ~ '/.*/.*/.*/' then
      raise exception 'Invalid attachment storage path' using errcode = 'P0001';
    end if;
  else
    -- Only http(s) links; blocks javascript:, data:, file: etc.
    new.url := btrim(new.url);
    if new.url !~* '^https?://' then
      raise exception 'Only http(s) links are allowed' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger prepare_attachment
  before insert on public.attachments
  for each row execute function public.prepare_attachment();

create or replace function public.log_attachment_changes()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.write_history(new.issue_id, 'attachment_added', 'attachment', null,
      coalesce(new.file_name, new.url),
      jsonb_build_object('attachment_id', new.id, 'kind', new.kind));
    return new;
  end if;
  perform public.write_history(old.issue_id, 'attachment_removed', 'attachment',
    coalesce(old.file_name, old.url), null,
    jsonb_build_object('attachment_id', old.id, 'kind', old.kind));
  return old;
end;
$$;

create trigger log_attachment_changes
  after insert or delete on public.attachments
  for each row execute function public.log_attachment_changes();

-- Comments: fill trusted columns, log.
create or replace function public.prepare_comment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_project uuid;
begin
  if tg_op = 'INSERT' then
    select project_id into v_project from public.issues where id = new.issue_id;
    if v_project is null then
      raise exception 'Issue not found' using errcode = 'P0001';
    end if;
    new.project_id := v_project;
    new.author_id := (select auth.uid());
    new.created_at := now();
    new.edited_at := null;
  else
    new.issue_id := old.issue_id;
    new.project_id := old.project_id;
    new.author_id := old.author_id;
    new.created_at := old.created_at;
    if new.body is distinct from old.body then
      new.edited_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger prepare_comment
  before insert or update on public.comments
  for each row execute function public.prepare_comment();

create or replace function public.log_comment_changes()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.write_history(new.issue_id, 'comment_added', 'comment', null, left(new.body, 280),
      jsonb_build_object('comment_id', new.id));
    return new;
  end if;
  perform public.write_history(old.issue_id, 'comment_deleted', 'comment', left(old.body, 280), null,
    jsonb_build_object('comment_id', old.id));
  return old;
end;
$$;

create trigger log_comment_changes
  after insert or delete on public.comments
  for each row execute function public.log_comment_changes();

-- Relations: fill trusted columns, log on the source issue.
create or replace function public.prepare_relation()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_project uuid;
begin
  select project_id into v_project from public.issues where id = new.source_issue_id;
  if v_project is null then
    raise exception 'Issue not found' using errcode = 'P0001';
  end if;
  new.project_id := v_project;
  new.created_by := (select auth.uid());
  new.created_at := now();
  return new;
end;
$$;

create trigger prepare_relation
  before insert on public.issue_relations
  for each row execute function public.prepare_relation();

create or replace function public.log_relation_changes()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_target text;
begin
  if tg_op = 'INSERT' then
    select p.key || '-' || lpad(i.number::text, 4, '0') into v_target
      from public.issues i join public.projects p on p.id = i.project_id where i.id = new.target_issue_id;
    perform public.write_history(new.source_issue_id, 'relation_added', new.relation_type::text, null, v_target,
      jsonb_build_object('relation_id', new.id, 'target_issue_id', new.target_issue_id));
    return new;
  end if;
  select p.key || '-' || lpad(i.number::text, 4, '0') into v_target
    from public.issues i join public.projects p on p.id = i.project_id where i.id = old.target_issue_id;
  if v_target is not null then
    perform public.write_history(old.source_issue_id, 'relation_removed', old.relation_type::text, v_target, null,
      jsonb_build_object('relation_id', old.id, 'target_issue_id', old.target_issue_id));
  end if;
  return old;
end;
$$;

create trigger log_relation_changes
  after insert or delete on public.issue_relations
  for each row execute function public.log_relation_changes();

-- History is append-only for application users (even via SECURITY DEFINER code
-- running on their behalf). Maintenance through the service role is still possible.
create or replace function public.protect_issue_history()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     or coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') in ('authenticated', 'anon') then
    raise exception 'Issue history is append-only' using errcode = '42501';
  end if;
  return coalesce(old, new);
end;
$$;

create trigger protect_issue_history
  before update or delete on public.issue_history
  for each row execute function public.protect_issue_history();

-- -----------------------------------------------------------------------------
-- Notifications derived from history
-- -----------------------------------------------------------------------------
create or replace function public.notify_from_history()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_issue public.issues;
  v_summary text;
  v_recipients uuid[];
begin
  if new.action not in ('created', 'assignee_changed', 'stage_changed', 'qa_passed',
                        'qa_failed', 'reopened', 'comment_added') then
    return new;
  end if;

  select * into v_issue from public.issues where id = new.issue_id;
  if v_issue.id is null then
    return new;
  end if;

  if new.action = 'assignee_changed' then
    if new.new_value is null then
      return new;
    end if;
    v_recipients := array[new.new_value::uuid];
    v_summary := 'assigned the issue to you';
  elsif new.action = 'created' then
    return new; -- the assignment (if any) is logged separately as assignee_changed
  elsif new.action = 'comment_added' then
    v_recipients := array[v_issue.assignee_id, v_issue.reporter_id];
    v_summary := 'commented: ' || left(coalesce(new.new_value, ''), 120);
  else
    v_recipients := array[v_issue.assignee_id, v_issue.reporter_id];
    v_summary := 'moved the issue to ' || coalesce(new.new_value, '');
  end if;

  insert into public.notifications (user_id, organization_id, issue_id, actor_id, action, summary)
  select distinct r, v_issue.organization_id, v_issue.id, new.actor_id, new.action, v_summary
  from unnest(v_recipients) as r
  where r is not null
    and r is distinct from new.actor_id
    and public.user_project_role(v_issue.project_id, r) is not null;
  return new;
end;
$$;

create trigger notify_from_history
  after insert on public.issue_history
  for each row execute function public.notify_from_history();
