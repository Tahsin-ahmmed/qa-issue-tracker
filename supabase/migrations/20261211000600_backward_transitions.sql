-- =============================================================================
-- Allow moving issues one step backward in the default workflow.
-- New projects get these transitions automatically; existing projects that
-- still use the default stage names are backfilled. Admins can remove or
-- change any of them in Workflow Settings. Role rules still apply (e.g.
-- developers can only move issues assigned to or reported by them).
-- =============================================================================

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
    -- forward
    (new.id, s_reported, s_assigned, '{admin,qa,developer}', false),
    (new.id, s_assigned, s_dev,      '{admin,qa,developer}', false),
    (new.id, s_dev,      s_ready,    '{admin,qa,developer}', false),
    (new.id, s_ready,    s_testing,  '{admin,qa}',           false),
    (new.id, s_testing,  s_passed,   '{admin,qa}',           false),
    (new.id, s_testing,  s_failed,   '{admin,qa}',           true),
    (new.id, s_failed,   s_dev,      '{admin,qa,developer}', false),
    (new.id, s_passed,   s_closed,   '{admin,qa}',           false),
    (new.id, s_closed,   s_reported, '{admin,qa}',           true),
    -- backward (one step)
    (new.id, s_assigned, s_reported, '{admin,qa,developer}', false),
    (new.id, s_dev,      s_assigned, '{admin,qa,developer}', false),
    (new.id, s_ready,    s_dev,      '{admin,qa,developer}', false),
    (new.id, s_testing,  s_ready,    '{admin,qa}',           false),
    (new.id, s_failed,   s_testing,  '{admin,qa}',           false),
    (new.id, s_passed,   s_testing,  '{admin,qa}',           false),
    (new.id, s_closed,   s_passed,   '{admin,qa}',           false);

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

-- Backfill existing projects (matched by default stage names; skipped if a stage was renamed).
insert into public.workflow_transitions (project_id, from_stage_id, to_stage_id, allowed_roles, requires_comment)
select f.project_id, f.id, t.id, b.roles::public.org_role[], false
from (values
  ('Assigned',       'Reported',       '{admin,qa,developer}'),
  ('In Development', 'Assigned',       '{admin,qa,developer}'),
  ('Ready for QA',   'In Development', '{admin,qa,developer}'),
  ('QA Testing',     'Ready for QA',   '{admin,qa}'),
  ('QA Failed',      'QA Testing',     '{admin,qa}'),
  ('QA Passed',      'QA Testing',     '{admin,qa}'),
  ('Closed',         'QA Passed',      '{admin,qa}')
) as b(from_name, to_name, roles)
join public.workflow_stages f on f.name = b.from_name
join public.workflow_stages t on t.name = b.to_name and t.project_id = f.project_id
on conflict (project_id, from_stage_id, to_stage_id) do nothing;
