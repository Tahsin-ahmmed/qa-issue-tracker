-- =============================================================================
-- QA Issue Tracker: core schema
-- Tables, enums, constraints and indexes. Security (RLS, grants) lives in
-- 20261211000200_security.sql; behaviour (triggers, RPCs) in later migrations.
-- =============================================================================

-- Fixed vocabularies. Workflow stages are deliberately NOT an enum: they are
-- rows in public.workflow_stages so every project can configure its own.
create type public.org_role as enum ('admin', 'qa', 'developer');
create type public.issue_priority as enum ('critical', 'high', 'medium', 'low');
create type public.issue_severity as enum ('blocker', 'critical', 'major', 'minor', 'trivial');
create type public.stage_category as enum ('open', 'in_progress', 'done');
create type public.qa_outcome as enum ('passed', 'failed');
create type public.project_status as enum ('active', 'archived');
create type public.attachment_kind as enum ('file', 'link');
create type public.relation_type as enum ('relates_to', 'blocks', 'duplicates');

-- -----------------------------------------------------------------------------
-- Profiles (1:1 with auth.users, created by trigger)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null default '' check (char_length(full_name) <= 120),
  avatar_url  text check (avatar_url is null or (avatar_url ~* '^https://' and char_length(avatar_url) <= 2048)),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index profiles_email_idx on public.profiles (lower(email));

-- -----------------------------------------------------------------------------
-- Organizations and membership
-- -----------------------------------------------------------------------------
create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 2 and 80),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.memberships (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  role            public.org_role not null default 'developer',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

create table public.invitations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email           text not null check (
                    email = lower(btrim(email))
                    and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                    and char_length(email) <= 254),
  role            public.org_role not null default 'developer',
  invited_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  accepted_at     timestamptz
);
create unique index invitations_pending_unique
  on public.invitations (organization_id, email) where accepted_at is null;
create index invitations_pending_email_idx
  on public.invitations (email) where accepted_at is null;

-- -----------------------------------------------------------------------------
-- Projects
-- -----------------------------------------------------------------------------
create table public.projects (
  id                            uuid primary key default gen_random_uuid(),
  organization_id               uuid not null references public.organizations (id) on delete cascade,
  name                          text not null check (char_length(btrim(name)) between 2 and 80),
  key                           text not null check (key ~ '^[A-Z][A-Z0-9]{1,9}$'),
  description                   text not null default '' check (char_length(description) <= 2000),
  status                        public.project_status not null default 'active',
  -- Transactional issue counter: incremented under a row lock by create_issue().
  issue_counter                 integer not null default 0 check (issue_counter >= 0),
  allow_developer_create_issues boolean not null default true,
  allow_developer_qa_verify     boolean not null default false,
  -- When true, non-admin org members need a project_members row to see the project.
  members_only                  boolean not null default false,
  created_by                    uuid references public.profiles (id) on delete set null,
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now(),
  unique (organization_id, key),
  unique (id, organization_id)
);

create table public.project_members (
  project_id      uuid not null,
  organization_id uuid not null,
  user_id         uuid not null,
  created_at      timestamptz not null default now(),
  primary key (project_id, user_id),
  foreign key (project_id, organization_id)
    references public.projects (id, organization_id) on delete cascade,
  -- A project member must be an organization member; removing the membership removes this row.
  foreign key (organization_id, user_id)
    references public.memberships (organization_id, user_id) on delete cascade
);
create index project_members_user_idx on public.project_members (user_id);
create index project_members_org_user_idx on public.project_members (organization_id, user_id);

-- -----------------------------------------------------------------------------
-- Workflow engine
-- -----------------------------------------------------------------------------
create table public.workflow_stages (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  color       text not null default '#64748b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  position    integer not null default 0,
  category    public.stage_category not null default 'open',
  is_initial  boolean not null default false,
  is_terminal boolean not null default false,
  -- Issues waiting for / under QA (used for the "QA pending" dashboard metric).
  is_qa_queue boolean not null default false,
  -- Entering a stage with an outcome is a QA verification event.
  qa_outcome  public.qa_outcome,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, project_id)
);
create unique index workflow_stages_name_unique on public.workflow_stages (project_id, lower(name));
create unique index workflow_stages_one_initial on public.workflow_stages (project_id) where is_initial;
create index workflow_stages_position_idx on public.workflow_stages (project_id, position);

create table public.workflow_transitions (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects (id) on delete cascade,
  from_stage_id    uuid not null,
  to_stage_id      uuid not null,
  allowed_roles    public.org_role[] not null default '{admin,qa,developer}'
                     check (cardinality(allowed_roles) > 0),
  requires_comment boolean not null default false,
  created_at       timestamptz not null default now(),
  unique (project_id, from_stage_id, to_stage_id),
  check (from_stage_id <> to_stage_id),
  foreign key (from_stage_id, project_id)
    references public.workflow_stages (id, project_id) on delete cascade,
  foreign key (to_stage_id, project_id)
    references public.workflow_stages (id, project_id) on delete cascade
);
create index workflow_transitions_from_idx on public.workflow_transitions (from_stage_id);
create index workflow_transitions_to_idx on public.workflow_transitions (to_stage_id);

-- -----------------------------------------------------------------------------
-- Labels
-- -----------------------------------------------------------------------------
create table public.labels (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  color       text not null default '#3b82f6' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, project_id)
);
create unique index labels_name_unique on public.labels (project_id, lower(name));

-- -----------------------------------------------------------------------------
-- Issues
-- -----------------------------------------------------------------------------
create table public.issues (
  id                 uuid primary key default gen_random_uuid(),
  -- organization_id is derivable from the project but is kept (and pinned by the
  -- composite FK below) because RLS, storage paths and dashboards filter on it.
  organization_id    uuid not null,
  project_id         uuid not null,
  number             integer not null check (number > 0),
  title              text not null check (char_length(btrim(title)) between 3 and 200),
  description        text not null check (char_length(btrim(description)) between 1 and 20000),
  steps_to_reproduce text not null default '' check (char_length(steps_to_reproduce) <= 20000),
  expected_result    text not null default '' check (char_length(expected_result) <= 10000),
  actual_result      text not null default '' check (char_length(actual_result) <= 10000),
  priority           public.issue_priority not null default 'medium',
  severity           public.issue_severity not null default 'major',
  stage_id           uuid not null,
  reporter_id        uuid references public.profiles (id) on delete set null,
  assignee_id        uuid references public.profiles (id) on delete set null,
  environment        text not null default '' check (char_length(environment) <= 200),
  found_in_version   text not null default '' check (char_length(found_in_version) <= 100),
  fixed_in_version   text not null default '' check (char_length(fixed_in_version) <= 100),
  due_date           date,
  verified_by        uuid references public.profiles (id) on delete set null,
  verified_at        timestamptz,
  archived_at        timestamptz,
  archived_by        uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (project_id, number),
  unique (id, project_id),
  foreign key (project_id, organization_id)
    references public.projects (id, organization_id) on delete cascade,
  -- The stage must belong to the same project as the issue.
  foreign key (stage_id, project_id)
    references public.workflow_stages (id, project_id)
);
create index issues_project_stage_idx on public.issues (project_id, stage_id) where archived_at is null;
create index issues_project_updated_idx on public.issues (project_id, updated_at desc);
create index issues_org_created_idx on public.issues (organization_id, created_at desc);
create index issues_assignee_idx on public.issues (assignee_id) where assignee_id is not null;
create index issues_reporter_idx on public.issues (reporter_id);
create index issues_stage_idx on public.issues (stage_id);

create table public.issue_labels (
  issue_id    uuid not null,
  label_id    uuid not null,
  project_id  uuid not null,
  created_at  timestamptz not null default now(),
  primary key (issue_id, label_id),
  -- Both composite FKs pin the same project_id: labels cannot cross projects.
  foreign key (issue_id, project_id) references public.issues (id, project_id) on delete cascade,
  foreign key (label_id, project_id) references public.labels (id, project_id) on delete cascade
);
create index issue_labels_label_idx on public.issue_labels (label_id);

-- -----------------------------------------------------------------------------
-- Attachments (uploaded files in Storage, or external evidence links)
-- -----------------------------------------------------------------------------
create table public.attachments (
  id              uuid primary key default gen_random_uuid(),
  issue_id        uuid not null,
  project_id      uuid not null,
  organization_id uuid not null,
  kind            public.attachment_kind not null,
  storage_path    text unique,
  file_name       text check (file_name is null or char_length(file_name) between 1 and 255),
  mime_type       text,
  size_bytes      bigint,
  url             text,
  title           text not null default '' check (char_length(title) <= 200),
  uploaded_by     uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  foreign key (issue_id, project_id) references public.issues (id, project_id) on delete cascade,
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade,
  constraint attachments_kind_shape check (
    (kind = 'file'
      and storage_path is not null
      and file_name is not null
      and mime_type in ('image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm')
      and size_bytes between 1 and 26214400
      and url is null)
    or
    (kind = 'link'
      and url is not null
      and url ~* '^https?://[^\s/$.?#][^\s]*$'
      and char_length(url) <= 2048
      and storage_path is null
      and mime_type is null
      and size_bytes is null)
  )
);
create index attachments_issue_idx on public.attachments (issue_id, created_at);

-- -----------------------------------------------------------------------------
-- Comments
-- -----------------------------------------------------------------------------
create table public.comments (
  id          uuid primary key default gen_random_uuid(),
  issue_id    uuid not null,
  project_id  uuid not null,
  author_id   uuid references public.profiles (id) on delete set null,
  body        text not null check (char_length(btrim(body)) between 1 and 10000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  edited_at   timestamptz,
  foreign key (issue_id, project_id) references public.issues (id, project_id) on delete cascade
);
create index comments_issue_idx on public.comments (issue_id, created_at);
create index comments_project_created_idx on public.comments (project_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Issue history (append-only audit trail; written only by triggers / RPCs)
-- -----------------------------------------------------------------------------
create table public.issue_history (
  id              bigint generated always as identity primary key,
  issue_id        uuid not null,
  project_id      uuid not null,
  organization_id uuid not null,
  actor_id        uuid references public.profiles (id) on delete set null,
  action          text not null check (action in (
                    'created', 'title_changed', 'description_changed', 'priority_changed',
                    'severity_changed', 'assignee_changed', 'stage_changed', 'qa_passed',
                    'qa_failed', 'reopened', 'field_changed', 'label_added', 'label_removed',
                    'attachment_added', 'attachment_removed', 'comment_added', 'comment_deleted',
                    'archived', 'restored', 'relation_added', 'relation_removed')),
  field           text,
  old_value       text,
  new_value       text,
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  foreign key (issue_id, project_id) references public.issues (id, project_id) on delete cascade,
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade
);
create index issue_history_issue_idx on public.issue_history (issue_id, created_at);
create index issue_history_project_idx on public.issue_history (project_id, created_at desc);
create index issue_history_org_idx on public.issue_history (organization_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Issue relations (same project only, enforced by composite FKs)
-- -----------------------------------------------------------------------------
create table public.issue_relations (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null,
  source_issue_id  uuid not null,
  target_issue_id  uuid not null,
  relation_type    public.relation_type not null default 'relates_to',
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  check (source_issue_id <> target_issue_id),
  unique (source_issue_id, target_issue_id, relation_type),
  foreign key (source_issue_id, project_id) references public.issues (id, project_id) on delete cascade,
  foreign key (target_issue_id, project_id) references public.issues (id, project_id) on delete cascade
);
create index issue_relations_target_idx on public.issue_relations (target_issue_id);

-- -----------------------------------------------------------------------------
-- In-app notifications (written by trigger from issue_history)
-- -----------------------------------------------------------------------------
create table public.notifications (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  issue_id        uuid not null references public.issues (id) on delete cascade,
  actor_id        uuid references public.profiles (id) on delete set null,
  action          text not null,
  summary         text not null default '',
  read_at         timestamptz,
  created_at      timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
