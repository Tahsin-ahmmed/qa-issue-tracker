-- =============================================================================
-- Storage (private evidence bucket), reporting RPC and Realtime publication.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Private bucket: 25 MB per file, images and videos only. Never public.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'qa-evidence', 'qa-evidence', false, 26214400,
  array['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Object names must be organization-id/project-id/issue-id/filename and point at
-- an issue the caller can access. Anything else is denied.
create or replace function public.can_access_evidence_path(p_path text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_parts text[];
begin
  if p_path is null or p_path !~ (
       '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
    || '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
    || '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
    || '[A-Za-z0-9._-]{1,200}$') then
    return false;
  end if;
  v_parts := string_to_array(p_path, '/');
  return exists (
    select 1 from public.issues i
    where i.id = v_parts[3]::uuid
      and i.project_id = v_parts[2]::uuid
      and i.organization_id = v_parts[1]::uuid
      and public.can_access_project(i.project_id)
  );
end;
$$;

create or replace function public.can_delete_evidence_path(p_path text, p_owner text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.can_access_evidence_path(p_path) then
    return false;
  end if;
  return p_owner = (select auth.uid())::text
      or public.is_org_admin((string_to_array(p_path, '/'))[1]::uuid);
end;
$$;

grant execute on function public.can_access_evidence_path(text) to authenticated;
grant execute on function public.can_delete_evidence_path(text, text) to authenticated;

create policy "qa-evidence: read with issue access"
  on storage.objects for select to authenticated
  using (bucket_id = 'qa-evidence' and public.can_access_evidence_path(name));

create policy "qa-evidence: upload with issue access"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'qa-evidence' and public.can_access_evidence_path(name));

create policy "qa-evidence: delete own or as admin"
  on storage.objects for delete to authenticated
  using (bucket_id = 'qa-evidence' and public.can_delete_evidence_path(name, owner_id));

-- No UPDATE policy: evidence files cannot be overwritten.

-- -----------------------------------------------------------------------------
-- Dashboard statistics. SECURITY INVOKER: RLS on issues/history applies, so a
-- caller only ever aggregates rows they are allowed to read.
-- -----------------------------------------------------------------------------
create or replace function public.dashboard_stats(
  p_org uuid,
  p_project uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_assignee uuid default null
)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_from timestamptz := coalesce(p_from, date_trunc('day', now()) - interval '29 days');
  v_to timestamptz := coalesce(p_to, now());
  v_result jsonb;
begin
  if not public.is_org_member(p_org) then
    raise exception 'Organization not found' using errcode = 'P0001';
  end if;
  if v_to < v_from then
    raise exception 'Invalid date range' using errcode = 'P0001';
  end if;
  if v_to - v_from > interval '366 days' then
    v_from := v_to - interval '366 days';
  end if;

  with base as (
    select i.id, i.priority, i.assignee_id, i.created_at,
           s.name as stage_name, s.color as stage_color, s.position as stage_position,
           s.category, s.is_terminal, s.is_qa_queue, s.qa_outcome
      from public.issues i
      join public.workflow_stages s on s.id = i.stage_id
     where i.organization_id = p_org
       and i.archived_at is null
       and (p_project is null or i.project_id = p_project)
       and (p_assignee is null or i.assignee_id = p_assignee)
       and (p_from is null or i.created_at >= p_from)
       and (p_to is null or i.created_at <= p_to)
  ),
  hist as (
    select h.action, h.actor_id, h.created_at, h.metadata
      from public.issue_history h
      join public.issues i on i.id = h.issue_id
     where h.organization_id = p_org
       and (p_project is null or h.project_id = p_project)
       and (p_assignee is null or i.assignee_id = p_assignee)
       and h.created_at >= v_from and h.created_at <= v_to
  ),
  days as (
    select d::date as day
      from generate_series(date_trunc('day', v_from), date_trunc('day', v_to), interval '1 day') d
  )
  select jsonb_build_object(
    'range', jsonb_build_object('from', v_from, 'to', v_to),
    'totals', (
      select jsonb_build_object(
        'total', count(*),
        'open', count(*) filter (where category = 'open'),
        'in_progress', count(*) filter (where category = 'in_progress'),
        'done', count(*) filter (where category = 'done'),
        'qa_pending', count(*) filter (where is_qa_queue),
        'qa_failed', count(*) filter (where qa_outcome = 'failed'),
        'qa_passed', count(*) filter (where qa_outcome = 'passed'),
        'closed', count(*) filter (where is_terminal),
        'high_priority', count(*) filter (where priority in ('critical', 'high') and category <> 'done')
      ) from base
    ),
    'by_priority', (
      select coalesce(jsonb_agg(jsonb_build_object('priority', pr.p, 'count',
               (select count(*) from base b where b.priority = pr.p and b.category <> 'done'))
             order by pr.ord), '[]'::jsonb)
        from unnest(enum_range(null::public.issue_priority)) with ordinality as pr(p, ord)
    ),
    'by_stage', (
      select coalesce(jsonb_agg(x order by x.position, x.name), '[]'::jsonb)
        from (
          select stage_name as name, min(stage_color) as color, min(stage_position) as position,
                 count(*) as count
            from base group by stage_name
        ) x
    ),
    'by_assignee', (
      select coalesce(jsonb_agg(x order by x.count desc), '[]'::jsonb)
        from (
          select assignee_id, count(*) as count
            from base where category <> 'done'
           group by assignee_id
        ) x
    ),
    'created_over_time', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'count', coalesce(c.count, 0)) order by d.day), '[]'::jsonb)
        from days d
        left join (
          select (h.created_at at time zone 'UTC')::date as day, count(*) as count
            from hist h where h.action = 'created' group by 1
        ) c on c.day = d.day
    ),
    'resolved_over_time', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'count', coalesce(c.count, 0)) order by d.day), '[]'::jsonb)
        from days d
        left join (
          select (h.created_at at time zone 'UTC')::date as day, count(*) as count
            from hist h
           where h.action in ('stage_changed', 'qa_passed')
             and h.metadata ->> 'to_category' = 'done'
             and coalesce(h.metadata ->> 'from_category', '') <> 'done'
           group by 1
        ) c on c.day = d.day
    ),
    'qa_activity', (
      select coalesce(jsonb_agg(x order by x.passed + x.failed desc), '[]'::jsonb)
        from (
          select actor_id,
                 count(*) filter (where action = 'qa_passed') as passed,
                 count(*) filter (where action = 'qa_failed') as failed
            from hist where action in ('qa_passed', 'qa_failed') and actor_id is not null
           group by actor_id
        ) x
    )
  ) into v_result;

  return v_result;
end;
$$;

grant execute on function public.dashboard_stats(uuid, uuid, timestamptz, timestamptz, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Realtime: only the tables the UI subscribes to. RLS applies to subscribers.
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.comments, public.issues, public.notifications;
  end if;
end;
$$;
