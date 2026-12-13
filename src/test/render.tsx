import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, type InitialEntry } from 'react-router'
import type { Label, Member, WorkflowStage, IssueListItem } from '@/types/domain'

export function renderWithProviders(ui: ReactElement, initialEntries?: InitialEntry[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const members: Member[] = [
  { user_id: uuid(1), organization_id: uuid(100), role: 'developer', created_at: '2026-01-01', profile: { id: uuid(1), email: 'dev@x.io', full_name: 'Dana Dev', avatar_url: null } },
  { user_id: uuid(2), organization_id: uuid(100), role: 'qa', created_at: '2026-01-01', profile: { id: uuid(2), email: 'qa@x.io', full_name: 'Quinn QA', avatar_url: null } },
]

export const labels: Label[] = [
  { id: uuid(10), project_id: uuid(200), name: 'UI', color: '#3b82f6' },
  { id: uuid(11), project_id: uuid(200), name: 'Crash', color: '#b91c1c' },
]

export const stage = (id: number, name: string, position: number, extra: Partial<WorkflowStage> = {}): WorkflowStage => ({
  id: uuid(id), project_id: uuid(200), name, color: '#64748b', position, category: 'open',
  is_initial: false, is_terminal: false, is_qa_queue: false, qa_outcome: null, ...extra,
})

export const issue = (over: Partial<IssueListItem> = {}): IssueListItem => ({
  id: uuid(300), organization_id: uuid(100), project_id: uuid(200), number: 7, title: 'Login button does nothing',
  description: 'desc', steps_to_reproduce: '', expected_result: '', actual_result: '', priority: 'high', severity: 'critical',
  stage_id: uuid(20), reporter_id: uuid(2), assignee_id: uuid(1), environment: '', found_in_version: '', fixed_in_version: '',
  due_date: null, verified_by: null, verified_at: null, archived_at: null, archived_by: null,
  created_at: '2026-01-01T00:00:00Z', updated_at: new Date().toISOString(),
  project_key: 'WEB', project_name: 'Website', issue_key: 'WEB-0007', stage_name: 'QA Testing', stage_color: '#8b5cf6',
  stage_category: 'in_progress', stage_position: 4, stage_qa_outcome: null, label_ids: [uuid(10)], ...over,
})
