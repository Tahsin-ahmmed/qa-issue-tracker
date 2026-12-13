-- =============================================================================
-- Any member of the project may move an issue to any stage of that project.
-- Configured transitions and role checks no longer apply; issue_history records
-- who moved the issue, from which stage to which, and when.
-- Still enforced: project access, archived issues are frozen, the target stage
-- must belong to the project, and moving into a QA-failed stage needs a reason.
-- The workflow_transitions table is kept (unused) so no data is destroyed.
-- =============================================================================

create or replace function public.transition_issue(p_issue uuid, p_to_stage uuid, p_comment text default null)
returns public.issues
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := public.require_user();
  v_issue public.issues;
  v_role public.org_role;
  v_target public.workflow_stages;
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

  if v_target.qa_outcome = 'failed' and v_comment is null then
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
