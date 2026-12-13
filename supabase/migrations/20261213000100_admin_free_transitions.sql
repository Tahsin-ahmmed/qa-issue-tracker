-- =============================================================================
-- Admins may move an issue to any stage of its project, even without a
-- configured transition (e.g. to correct a mistake). QA and developers still
-- follow the configured workflow. A reason is still required when moving into
-- a QA-failed stage or along a transition marked "requires comment".
-- =============================================================================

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
  if v_transition.id is null and v_role <> 'admin' then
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

  if (coalesce(v_transition.requires_comment, false) or v_target.qa_outcome = 'failed') and v_comment is null then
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

revoke execute on function public.transition_issue(uuid, uuid, text) from public, anon;
grant execute on function public.transition_issue(uuid, uuid, text) to authenticated;
