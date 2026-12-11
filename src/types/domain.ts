/**
 * Domain types mirroring the Postgres schema (supabase/migrations).
 * Rows come back from Supabase as plain JSON; API modules map them to these.
 */

export type OrgRole = 'admin' | 'qa' | 'developer'
export type Priority = 'critical' | 'high' | 'medium' | 'low'
export type Severity = 'blocker' | 'critical' | 'major' | 'minor' | 'trivial'
export type StageCategory = 'open' | 'in_progress' | 'done'
export type QaOutcome = 'passed' | 'failed'
export type ProjectStatus = 'active' | 'archived'
export type AttachmentKind = 'file' | 'link'
export type RelationType = 'relates_to' | 'blocks' | 'duplicates'

export interface Profile {
  id: string
  email: string
  full_name: string
  avatar_url: string | null
}

export interface Organization {
  id: string
  name: string
  created_by: string | null
  created_at: string
}

export interface OrgMembership {
  organization: Organization
  role: OrgRole
}

export interface Member {
  user_id: string
  organization_id: string
  role: OrgRole
  created_at: string
  profile: Profile
}

export interface Invitation {
  id: string
  organization_id: string
  email: string
  role: OrgRole
  invited_by: string | null
  created_at: string
}

export interface Project {
  id: string
  organization_id: string
  name: string
  key: string
  description: string
  status: ProjectStatus
  issue_counter: number
  allow_developer_create_issues: boolean
  allow_developer_qa_verify: boolean
  members_only: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface ProjectMember {
  project_id: string
  organization_id: string
  user_id: string
}

export interface WorkflowStage {
  id: string
  project_id: string
  name: string
  color: string
  position: number
  category: StageCategory
  is_initial: boolean
  is_terminal: boolean
  is_qa_queue: boolean
  qa_outcome: QaOutcome | null
}

export interface WorkflowTransition {
  id: string
  project_id: string
  from_stage_id: string
  to_stage_id: string
  allowed_roles: OrgRole[]
  requires_comment: boolean
}

export interface Label {
  id: string
  project_id: string
  name: string
  color: string
}

export interface Issue {
  id: string
  organization_id: string
  project_id: string
  number: number
  title: string
  description: string
  steps_to_reproduce: string
  expected_result: string
  actual_result: string
  priority: Priority
  severity: Severity
  stage_id: string
  reporter_id: string | null
  assignee_id: string | null
  environment: string
  found_in_version: string
  fixed_in_version: string
  due_date: string | null
  verified_by: string | null
  verified_at: string | null
  archived_at: string | null
  archived_by: string | null
  created_at: string
  updated_at: string
}

/** Row of the issue_list view: an issue plus project/stage/label context. */
export interface IssueListItem extends Issue {
  project_key: string
  project_name: string
  issue_key: string
  stage_name: string
  stage_color: string
  stage_category: StageCategory
  stage_position: number
  stage_qa_outcome: QaOutcome | null
  label_ids: string[]
}

export interface Attachment {
  id: string
  issue_id: string
  project_id: string
  organization_id: string
  kind: AttachmentKind
  storage_path: string | null
  file_name: string | null
  mime_type: string | null
  size_bytes: number | null
  url: string | null
  title: string
  uploaded_by: string | null
  created_at: string
}

export interface Comment {
  id: string
  issue_id: string
  project_id: string
  author_id: string | null
  body: string
  created_at: string
  updated_at: string
  edited_at: string | null
}

export type HistoryAction =
  | 'created' | 'title_changed' | 'description_changed' | 'priority_changed'
  | 'severity_changed' | 'assignee_changed' | 'stage_changed' | 'qa_passed'
  | 'qa_failed' | 'reopened' | 'field_changed' | 'label_added' | 'label_removed'
  | 'attachment_added' | 'attachment_removed' | 'comment_added' | 'comment_deleted'
  | 'archived' | 'restored' | 'relation_added' | 'relation_removed'

export interface HistoryEntry {
  id: number
  issue_id: string
  project_id: string
  organization_id: string
  actor_id: string | null
  action: HistoryAction
  field: string | null
  old_value: string | null
  new_value: string | null
  metadata: Record<string, unknown>
  created_at: string
}

export interface IssueRelation {
  id: string
  project_id: string
  source_issue_id: string
  target_issue_id: string
  relation_type: RelationType
  created_by: string | null
  created_at: string
}

export interface Notification {
  id: string
  user_id: string
  organization_id: string
  issue_id: string
  actor_id: string | null
  action: string
  summary: string
  read_at: string | null
  created_at: string
}
