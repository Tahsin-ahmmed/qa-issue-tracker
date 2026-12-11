-- =============================================================================
-- Trusted RPC functions (called through supabase.rpc()).
-- Each validates the caller (auth.uid()), membership and role itself, because
-- SECURITY DEFINER bypasses RLS. Errors meant for users use SQLSTATE P0001.
-- =============================================================================

create or replace function public.require_user()
returns uuid
language plpgsql stable set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

-- -----------------------------------------------------------------------------
-- Organizations
-- -----------------------------------------------------------------------------
create or replace function public.create_organization(p_name text)
returns public.organizations
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_org public.organizations;
begin
  if (select count(*) from public.memberships where user_id = v_uid and role = 'admin') >= 20 then
    raise exception 'Organization limit reached' using errcode = 'P0001';
  end if;
  insert into public.organizations (name, created_by)
  values (btrim(p_name), v_uid)
  returning * into v_org;
  insert into public.memberships (organization_id, user_id, role)
  values (v_org.id, v_uid, 'admin');
  return v_org;
end;
$$;

-- Lets a signed-in user pick up invitations for their confirmed email
-- (covers invites created after the account already existed).
create or replace function public.accept_pending_invitations()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_email text;
  v_confirmed timestamptz;
begin
  select email, email_confirmed_at into v_email, v_confirmed from auth.users where id = v_uid;
  if v_email is null or v_confirmed is null then
    return 0;
  end if;
  return public.claim_invitations(v_uid, v_email);
end;
$$;

-- -----------------------------------------------------------------------------
-- Team management
-- -----------------------------------------------------------------------------

-- Returns {status: 'added' | 'invited' | 'already_member'}.
-- 'invited' means no account exists yet: the invite-member Edge Function then
-- sends the Supabase Auth invitation email.
create or replace function public.invite_member(p_org uuid, p_email text, p_role public.org_role)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_email text := lower(btrim(p_email));
  v_user uuid;
begin
  if not public.is_org_admin(p_org) then
    raise exception 'Only admins can invite members' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Invalid email address' using errcode = 'P0001';
  end if;

  select id into v_user from public.profiles where lower(email) = v_email limit 1;
  if v_user is not null then
    if exists (select 1 from public.memberships where organization_id = p_org and user_id = v_user) then
      return jsonb_build_object('status', 'already_member', 'user_id', v_user);
    end if;
    insert into public.memberships (organization_id, user_id, role) values (p_org, v_user, p_role);
    return jsonb_build_object('status', 'added', 'user_id', v_user);
  end if;

  insert into public.invitations (organization_id, email, role, invited_by)
  values (p_org, v_email, p_role, v_uid)
  on conflict (organization_id, email) where accepted_at is null
  do update set role = excluded.role, invited_by = excluded.invited_by, created_at = now();
  return jsonb_build_object('status', 'invited', 'email', v_email);
end;
$$;

create or replace function public.update_member_role(p_org uuid, p_user uuid, p_role public.org_role)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_user();
  if not public.is_org_admin(p_org) then
    raise exception 'Only admins can change roles' using errcode = '42501';
  end if;
  update public.memberships set role = p_role where organization_id = p_org and user_id = p_user;
  if not found then
    raise exception 'Member not found' using errcode = 'P0001';
  end if;
end;
$$;

-- Admins can remove anyone; any member can remove themselves (leave).
create or replace function public.remove_member(p_org uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
begin
  if not (public.is_org_admin(p_org) or (p_user = v_uid and public.is_org_member(p_org))) then
    raise exception 'Only admins can remove members' using errcode = '42501';
  end if;
  delete from public.memberships where organization_id = p_org and user_id = p_user;
  if not found then
    raise exception 'Member not found' using errcode = 'P0001';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Projects
-- -----------------------------------------------------------------------------
create or replace function public.create_project(
  p_org uuid, p_name text, p_key text, p_description text default ''
)
returns public.projects
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_project public.projects;
begin
  if not public.is_org_admin(p_org) then
    raise exception 'Only admins can create projects' using errcode = '42501';
  end if;
  if exists (select 1 from public.projects where organization_id = p_org and key = upper(btrim(p_key))) then
    raise exception 'A project with key % already exists', upper(btrim(p_key)) using errcode = 'P0001';
  end if;
  -- The seed_project_defaults trigger adds the default workflow and labels.
  insert into public.projects (organization_id, name, key, description, created_by)
  values (p_org, btrim(p_name), upper(btrim(p_key)), coalesce(btrim(p_description), ''), v_uid)
  returning * into v_project;
  return v_project;
end;
$$;

-- -----------------------------------------------------------------------------
-- Workflow configuration helpers
-- -----------------------------------------------------------------------------
create or replace function public.set_initial_stage(p_stage uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_project uuid;
begin
  perform public.require_user();
  select project_id into v_project from public.workflow_stages where id = p_stage;
  if v_project is null or not public.is_project_admin(v_project) then
    raise exception 'Only admins can configure the workflow' using errcode = '42501';
  end if;
  update public.workflow_stages set is_initial = false where project_id = v_project and is_initial and id <> p_stage;
  update public.workflow_stages set is_initial = true where id = p_stage;
end;
$$;

create or replace function public.reorder_stages(p_project uuid, p_stage_ids uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_user();
  if not public.is_project_admin(p_project) then
    raise exception 'Only admins can configure the workflow' using errcode = '42501';
  end if;
  if (select count(*) from public.workflow_stages where project_id = p_project)
     <> coalesce(cardinality(p_stage_ids), 0)
     or exists (
       select 1 from unnest(p_stage_ids) as s(id)
       where not exists (select 1 from public.workflow_stages w where w.id = s.id and w.project_id = p_project)
     ) then
    raise exception 'Stage list does not match the project workflow' using errcode = 'P0001';
  end if;
  update public.workflow_stages w
     set position = s.ord - 1
    from unnest(p_stage_ids) with ordinality as s(id, ord)
   where w.id = s.id and w.project_id = p_project;
end;
$$;

-- -----------------------------------------------------------------------------
-- Issues
-- -----------------------------------------------------------------------------
create or replace function public.create_issue(
  p_project uuid,
  p_title text,
  p_description text,
  p_steps_to_reproduce text default '',
  p_expected_result text default '',
  p_actual_result text default '',
  p_priority public.issue_priority default 'medium',
  p_severity public.issue_severity default 'major',
  p_assignee uuid default null,
  p_environment text default '',
  p_found_in_version text default '',
  p_due_date date default null,
  p_label_ids uuid[] default '{}'
)
returns public.issues
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_role public.org_role;
  v_project public.projects;
  v_stage uuid;
  v_number integer;
  v_issue public.issues;
begin
  v_role := public.project_role(p_project);
  if v_role is null then
    raise exception 'Project not found' using errcode = 'P0001';
  end if;

  select * into v_project from public.projects where id = p_project;
  if v_project.status <> 'active' then
    raise exception 'Issues cannot be created in an archived project' using errcode = 'P0001';
  end if;
  if v_role = 'developer' and not v_project.allow_developer_create_issues then
    raise exception 'Developers cannot create issues in this project' using errcode = '42501';
  end if;

  select id into v_stage from public.workflow_stages where project_id = p_project and is_initial;
  if v_stage is null then
    raise exception 'The project workflow has no initial stage' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from unnest(coalesce(p_label_ids, '{}')) as l(id)
    where not exists (select 1 from public.labels x where x.id = l.id and x.project_id = p_project)
  ) then
    raise exception 'One or more labels do not belong to this project' using errcode = 'P0001';
  end if;

  -- Transactional numbering: the UPDATE takes a row lock on the project, so
  -- concurrent creators are serialized and can never receive the same number.
  update public.projects
     set issue_counter = issue_counter + 1
   where id = p_project
  returning issue_counter into v_number;

  insert into public.issues (
    organization_id, project_id, number, title, description, steps_to_reproduce,
    expected_result, actual_result, priority, severity, stage_id, reporter_id,
    assignee_id, environment, found_in_version, due_date
  ) values (
    v_project.organization_id, p_project, v_number, p_title, p_description,
    coalesce(p_steps_to_reproduce, ''), coalesce(p_expected_result, ''), coalesce(p_actual_result, ''),
    coalesce(p_priority, 'medium'), coalesce(p_severity, 'major'), v_stage, v_uid,
    p_assignee, coalesce(btrim(p_environment), ''), coalesce(btrim(p_found_in_version), ''), p_due_date
  )
  returning * into v_issue;

  insert into public.issue_labels (issue_id, label_id, project_id)
  select v_issue.id, l.id, p_project from (select distinct unnest(coalesce(p_label_ids, '{}')) as id) l;

  return v_issue;
end;
$$;

create or replace function public.set_issue_labels(p_issue uuid, p_label_ids uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_project uuid;
begin
  perform public.require_user();
  if not public.can_edit_issue(p_issue) then
    raise exception 'You do not have permission to edit this issue' using errcode = '42501';
  end if;
  select project_id into v_project from public.issues where id = p_issue;
  if exists (
    select 1 from unnest(coalesce(p_label_ids, '{}')) as l(id)
    where not exists (select 1 from public.labels x where x.id = l.id and x.project_id = v_project)
  ) then
    raise exception 'One or more labels do not belong to this project' using errcode = 'P0001';
  end if;

  delete from public.issue_labels
   where issue_id = p_issue and not (label_id = any (coalesce(p_label_ids, '{}')));
  insert into public.issue_labels (issue_id, label_id, project_id)
  select p_issue, l.id, v_project
    from (select distinct unnest(coalesce(p_label_ids, '{}')) as id) l
  on conflict do nothing;
end;
$$;

-- Admin, QA, or the original reporter may archive / restore an issue.
create or replace function public.set_issue_archived(p_issue uuid, p_archived boolean)
returns public.issues
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_issue public.issues;
  v_role public.org_role;
begin
  select * into v_issue from public.issues where id = p_issue for update;
  v_role := case when v_issue.id is null then null else public.project_role(v_issue.project_id) end;
  if v_role is null then
    raise exception 'Issue not found' using errcode = 'P0001';
  end if;
  if not (v_role in ('admin', 'qa') or v_issue.reporter_id = v_uid) then
    raise exception 'You do not have permission to archive this issue' using errcode = '42501';
  end if;
  update public.issues
     set archived_at = case when p_archived then coalesce(archived_at, now()) else null end,
         archived_by = case when p_archived then v_uid else null end
   where id = p_issue
  returning * into v_issue;
  return v_issue;
end;
$$;

-- -----------------------------------------------------------------------------
-- Workflow transitions: the ONLY way an issue changes stage.
-- -----------------------------------------------------------------------------
create or replace function public.transition_issue(p_issue uuid, p_to_stage uuid, p_comment text default null)
returns public.issues
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_issue public.issues;
  v_role public.org_role;
  v_project public.projects;
  v_target public.workflow_stages;
  v_transition public.workflow_transitions;
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
begin
  -- Lock the issue row so concurrent transitions are serialized.
  select * into v_issue from public.issues where id = p_issue for update;
  v_role := case when v_issue.id is null then null else public.project_role(v_issue.project_id) end;
  if v_role is null then
    raise exception 'Issue not found' using errcode = 'P0001';
  end if;
  if v_issue.archived_at is not null then
    raise exception 'Archived issues cannot change stage' using errcode = 'P0001';
  end if;

  select * into v_target from public.workflow_stages
   where id = p_to_stage and project_id = v_issue.project_id;
  if v_target.id is null then
    raise exception 'Target stage does not belong to this project' using errcode = 'P0001';
  end if;
  if v_target.id = v_issue.stage_id then
    raise exception 'The issue is already in this stage' using errcode = 'P0001';
  end if;

  select * into v_transition from public.workflow_transitions
   where project_id = v_issue.project_id
     and from_stage_id = v_issue.stage_id
     and to_stage_id = p_to_stage;
  if v_transition.id is null then
    raise exception 'This transition is not allowed by the project workflow' using errcode = 'P0001';
  end if;

  if v_role <> 'admin' and not (v_role = any (v_transition.allowed_roles)) then
    raise exception 'Your role is not allowed to perform this transition' using errcode = '42501';
  end if;

  select * into v_project from public.projects where id = v_issue.project_id;
  if v_role = 'developer' then
    if v_uid is distinct from v_issue.assignee_id and v_uid is distinct from v_issue.reporter_id then
      raise exception 'Developers can only move issues assigned to them' using errcode = '42501';
    end if;
    if v_target.qa_outcome = 'passed' and not v_project.allow_developer_qa_verify then
      raise exception 'Developers cannot mark issues as QA Passed in this project' using errcode = '42501';
    end if;
  end if;

  if (v_transition.requires_comment or v_target.qa_outcome = 'failed') and v_comment is null then
    raise exception 'A comment explaining this transition is required' using errcode = 'P0001';
  end if;

  -- Read by log_issue_changes() so the reason is stored on the history entry.
  perform set_config('app.transition_reason', coalesce(v_comment, ''), true);

  update public.issues
     set stage_id = p_to_stage,
         verified_by = case when v_target.qa_outcome = 'passed' then v_uid
                            when v_target.category <> 'done' then null
                            else verified_by end,
         verified_at = case when v_target.qa_outcome = 'passed' then now()
                            when v_target.category <> 'done' then null
                            else verified_at end
   where id = p_issue
  returning * into v_issue;

  perform set_config('app.transition_reason', '', true);

  if v_comment is not null then
    insert into public.comments (issue_id, project_id, author_id, body)
    values (p_issue, v_issue.project_id, v_uid, v_comment);
  end if;

  return v_issue;
end;
$$;
