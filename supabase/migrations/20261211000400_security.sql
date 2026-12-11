-- =============================================================================
-- Row Level Security, table/column privileges and function EXECUTE grants.
--
-- Model:
--   * Every table has RLS enabled.
--   * Supabase grants broad default privileges to anon/authenticated; they are
--     revoked here and re-granted narrowly (including column-level UPDATE
--     grants, so sensitive columns such as issues.stage_id can only change
--     through trusted RPCs).
--   * anon gets nothing.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Reset privileges
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

-- -----------------------------------------------------------------------------
-- Enable RLS everywhere
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.workflow_stages enable row level security;
alter table public.workflow_transitions enable row level security;
alter table public.labels enable row level security;
alter table public.issues enable row level security;
alter table public.issue_labels enable row level security;
alter table public.attachments enable row level security;
alter table public.comments enable row level security;
alter table public.issue_history enable row level security;
alter table public.issue_relations enable row level security;
alter table public.notifications enable row level security;

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;

create policy profiles_select on public.profiles
  for select to authenticated using (public.shares_org_with(id));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- organizations (created via create_organization RPC)
-- -----------------------------------------------------------------------------
grant select on public.organizations to authenticated;
grant update (name) on public.organizations to authenticated;

create policy organizations_select on public.organizations
  for select to authenticated using (public.is_org_member(id));
create policy organizations_update_admin on public.organizations
  for update to authenticated
  using (public.is_org_admin(id)) with check (public.is_org_admin(id));

-- -----------------------------------------------------------------------------
-- memberships (written only through RPCs: invite/update_member_role/remove_member)
-- -----------------------------------------------------------------------------
grant select on public.memberships to authenticated;

create policy memberships_select on public.memberships
  for select to authenticated using (public.is_org_member(organization_id));

-- -----------------------------------------------------------------------------
-- invitations (created via invite_member RPC; admins may revoke)
-- -----------------------------------------------------------------------------
grant select, delete on public.invitations to authenticated;

create policy invitations_select_admin on public.invitations
  for select to authenticated using (public.is_org_admin(organization_id));
create policy invitations_delete_admin on public.invitations
  for delete to authenticated using (public.is_org_admin(organization_id) and accepted_at is null);

-- -----------------------------------------------------------------------------
-- projects (created via create_project RPC; issue_counter / key are not updatable)
-- -----------------------------------------------------------------------------
grant select on public.projects to authenticated;
grant update (name, description, status, allow_developer_create_issues, allow_developer_qa_verify, members_only)
  on public.projects to authenticated;

create policy projects_select on public.projects
  for select to authenticated using (public.can_access_project(id));
create policy projects_update_admin on public.projects
  for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));

-- -----------------------------------------------------------------------------
-- project_members
-- -----------------------------------------------------------------------------
grant select, delete on public.project_members to authenticated;
grant insert (project_id, organization_id, user_id) on public.project_members to authenticated;

create policy project_members_select on public.project_members
  for select to authenticated using (public.is_org_member(organization_id));
create policy project_members_insert_admin on public.project_members
  for insert to authenticated with check (public.is_org_admin(organization_id));
create policy project_members_delete_admin on public.project_members
  for delete to authenticated using (public.is_org_admin(organization_id));

-- -----------------------------------------------------------------------------
-- workflow_stages / workflow_transitions (admin-configurable)
-- -----------------------------------------------------------------------------
grant select, delete on public.workflow_stages to authenticated;
grant insert (project_id, name, color, position, category, is_terminal, is_qa_queue, qa_outcome)
  on public.workflow_stages to authenticated;
grant update (name, color, position, category, is_terminal, is_qa_queue, qa_outcome)
  on public.workflow_stages to authenticated;

create policy workflow_stages_select on public.workflow_stages
  for select to authenticated using (public.can_access_project(project_id));
create policy workflow_stages_insert_admin on public.workflow_stages
  for insert to authenticated with check (public.is_project_admin(project_id));
create policy workflow_stages_update_admin on public.workflow_stages
  for update to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy workflow_stages_delete_admin on public.workflow_stages
  for delete to authenticated using (public.is_project_admin(project_id));

grant select, delete on public.workflow_transitions to authenticated;
grant insert (project_id, from_stage_id, to_stage_id, allowed_roles, requires_comment)
  on public.workflow_transitions to authenticated;
grant update (allowed_roles, requires_comment) on public.workflow_transitions to authenticated;

create policy workflow_transitions_select on public.workflow_transitions
  for select to authenticated using (public.can_access_project(project_id));
create policy workflow_transitions_insert_admin on public.workflow_transitions
  for insert to authenticated with check (public.is_project_admin(project_id));
create policy workflow_transitions_update_admin on public.workflow_transitions
  for update to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy workflow_transitions_delete_admin on public.workflow_transitions
  for delete to authenticated using (public.is_project_admin(project_id));

-- -----------------------------------------------------------------------------
-- labels (admin-configurable)
-- -----------------------------------------------------------------------------
grant select, delete on public.labels to authenticated;
grant insert (project_id, name, color) on public.labels to authenticated;
grant update (name, color) on public.labels to authenticated;

create policy labels_select on public.labels
  for select to authenticated using (public.can_access_project(project_id));
create policy labels_insert_admin on public.labels
  for insert to authenticated with check (public.is_project_admin(project_id));
create policy labels_update_admin on public.labels
  for update to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy labels_delete_admin on public.labels
  for delete to authenticated using (public.is_project_admin(project_id));

-- -----------------------------------------------------------------------------
-- issues
--   INSERT: create_issue RPC only (transactional numbering).
--   UPDATE: descriptive fields only (column grants); stage via transition_issue,
--           archive via set_issue_archived.
--   DELETE: never (archive instead).
-- -----------------------------------------------------------------------------
grant select on public.issues to authenticated;
grant update (title, description, steps_to_reproduce, expected_result, actual_result,
              priority, severity, assignee_id, environment, found_in_version,
              fixed_in_version, due_date)
  on public.issues to authenticated;

create policy issues_select on public.issues
  for select to authenticated using (public.can_access_project(project_id));
create policy issues_update on public.issues
  for update to authenticated
  using (public.can_edit_issue(id))
  with check (public.can_access_project(project_id));

-- -----------------------------------------------------------------------------
-- issue_labels (written via create_issue / set_issue_labels RPCs)
-- -----------------------------------------------------------------------------
grant select on public.issue_labels to authenticated;

create policy issue_labels_select on public.issue_labels
  for select to authenticated using (public.can_access_project(project_id));

-- -----------------------------------------------------------------------------
-- attachments (trusted columns are set by the prepare_attachment trigger)
-- -----------------------------------------------------------------------------
grant select, delete on public.attachments to authenticated;
grant insert (issue_id, kind, storage_path, file_name, mime_type, size_bytes, url, title)
  on public.attachments to authenticated;

create policy attachments_select on public.attachments
  for select to authenticated using (public.can_access_project(project_id));
create policy attachments_insert on public.attachments
  for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and public.can_access_project(project_id));
create policy attachments_delete on public.attachments
  for delete to authenticated
  using (public.can_access_project(project_id)
         and (uploaded_by = (select auth.uid()) or public.is_project_admin(project_id)));

-- -----------------------------------------------------------------------------
-- comments (author_id / project_id set by the prepare_comment trigger)
-- -----------------------------------------------------------------------------
grant select, delete on public.comments to authenticated;
grant insert (issue_id, body) on public.comments to authenticated;
grant update (body) on public.comments to authenticated;

create policy comments_select on public.comments
  for select to authenticated using (public.can_access_project(project_id));
create policy comments_insert on public.comments
  for insert to authenticated
  with check (author_id = (select auth.uid()) and public.can_access_project(project_id));
create policy comments_update_own on public.comments
  for update to authenticated
  using (author_id = (select auth.uid()) and public.can_access_project(project_id))
  with check (author_id = (select auth.uid()));
create policy comments_delete on public.comments
  for delete to authenticated
  using (public.can_access_project(project_id)
         and (author_id = (select auth.uid()) or public.is_project_admin(project_id)));

-- -----------------------------------------------------------------------------
-- issue_history: read-only for users. No INSERT/UPDATE/DELETE privilege at all;
-- rows are written by SECURITY DEFINER triggers, and protect_issue_history
-- blocks tampering even from definer code acting for a user.
-- -----------------------------------------------------------------------------
grant select on public.issue_history to authenticated;

create policy issue_history_select on public.issue_history
  for select to authenticated using (public.can_access_project(project_id));

-- -----------------------------------------------------------------------------
-- issue_relations
-- -----------------------------------------------------------------------------
grant select, delete on public.issue_relations to authenticated;
grant insert (source_issue_id, target_issue_id, relation_type) on public.issue_relations to authenticated;

create policy issue_relations_select on public.issue_relations
  for select to authenticated using (public.can_access_project(project_id));
create policy issue_relations_insert on public.issue_relations
  for insert to authenticated
  with check (created_by = (select auth.uid()) and public.can_access_project(project_id));
create policy issue_relations_delete on public.issue_relations
  for delete to authenticated
  using (public.can_access_project(project_id)
         and (created_by = (select auth.uid()) or public.project_role(project_id) in ('admin', 'qa')));

-- -----------------------------------------------------------------------------
-- notifications (own only)
-- -----------------------------------------------------------------------------
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete_own on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Issue list view (security_invoker: underlying RLS applies to the caller)
-- -----------------------------------------------------------------------------
create view public.issue_list with (security_invoker = true) as
select
  i.*,
  p.key as project_key,
  p.name as project_name,
  p.key || '-' || lpad(i.number::text, 4, '0') as issue_key,
  s.name as stage_name,
  s.color as stage_color,
  s.category as stage_category,
  s.position as stage_position,
  s.qa_outcome as stage_qa_outcome,
  coalesce(
    (select array_agg(il.label_id order by il.created_at) from public.issue_labels il where il.issue_id = i.id),
    '{}'::uuid[]
  ) as label_ids
from public.issues i
join public.projects p on p.id = i.project_id
join public.workflow_stages s on s.id = i.stage_id;

grant select on public.issue_list to authenticated;

-- -----------------------------------------------------------------------------
-- Function EXECUTE grants
-- -----------------------------------------------------------------------------
-- Helpers used inside RLS policies must be executable by the querying role.
grant execute on function public.current_org_role(uuid) to authenticated;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.is_org_admin(uuid) to authenticated;
grant execute on function public.project_role(uuid) to authenticated;
grant execute on function public.can_access_project(uuid) to authenticated;
grant execute on function public.is_project_admin(uuid) to authenticated;
grant execute on function public.shares_org_with(uuid) to authenticated;
grant execute on function public.can_edit_issue(uuid) to authenticated;
-- user_project_role(project, user) reveals another user's access; keep it internal.

-- RPCs
grant execute on function public.create_organization(text) to authenticated;
grant execute on function public.accept_pending_invitations() to authenticated;
grant execute on function public.invite_member(uuid, text, public.org_role) to authenticated;
grant execute on function public.update_member_role(uuid, uuid, public.org_role) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.create_project(uuid, text, text, text) to authenticated;
grant execute on function public.set_initial_stage(uuid) to authenticated;
grant execute on function public.reorder_stages(uuid, uuid[]) to authenticated;
grant execute on function public.create_issue(uuid, text, text, text, text, text, public.issue_priority,
  public.issue_severity, uuid, text, text, date, uuid[]) to authenticated;
grant execute on function public.set_issue_labels(uuid, uuid[]) to authenticated;
grant execute on function public.set_issue_archived(uuid, boolean) to authenticated;
grant execute on function public.transition_issue(uuid, uuid, text) to authenticated;
grant execute on function public.require_user() to authenticated;
