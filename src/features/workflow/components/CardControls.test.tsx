import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { issue, members, renderWithProviders, stage, uuid } from '@/test/render'
import type { WorkflowTransition } from '@/types/domain'
import { AssigneeControl, PriorityControl, SeverityControl, StatusControl } from './CardControls'
import { DraggableIssueCard } from './IssueCard'

const updateIssue = vi.fn()
const transition = vi.fn()
vi.mock('@/features/issues/api', () => ({
  useUpdateIssue: () => ({ mutateAsync: updateIssue }),
  useTransitionIssue: () => ({ mutateAsync: transition, isPending: false }),
}))

function Board({ children }: { children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  return <DndContext sensors={sensors}>{children}</DndContext>
}

const stages = [stage(20, 'QA Testing', 4), stage(21, 'Ready for QA', 3)]
const transitions: WorkflowTransition[] = [
  { id: 't', project_id: uuid(200), from_stage_id: uuid(20), to_stage_id: uuid(21), allowed_roles: ['admin', 'qa'], requires_comment: false },
]
const ctx = {
  stages,
  transitions,
  role: 'qa' as const, userId: uuid(2), project: { allow_developer_qa_verify: false },
}

function renderCard(editable = true) {
  const onOpen = vi.fn()
  const item = issue()
  renderWithProviders(
    <Board>
      <DraggableIssueCard issue={item} labels={new Map()} assignee={null} draggable onOpen={onOpen} controls={{
        status: <StatusControl issue={item} ctx={ctx} />,
        priority: <PriorityControl issue={item} editable={editable} />,
        severity: <SeverityControl issue={item} editable={editable} />,
        assignee: <AssigneeControl issue={item} members={members} editable={editable} />,
      }} />
    </Board>,
  )
  return onOpen
}

describe('card quick edits', () => {
  beforeEach(() => {
    updateIssue.mockReset().mockResolvedValue(undefined)
    transition.mockReset().mockResolvedValue({})
  })

  it('changes priority from the card without opening the issue', async () => {
    const onOpen = renderCard()
    await userEvent.click(screen.getByRole('button', { name: /Priority: High/ }))
    await userEvent.click(await screen.findByRole('menuitemradio', { name: /Critical/ }))
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith({ issueId: uuid(300), patch: { priority: 'critical' } }))
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('changes severity from the card', async () => {
    const onOpen = renderCard()
    await userEvent.click(screen.getByRole('button', { name: /Severity: Critical/ }))
    await userEvent.click(await screen.findByRole('menuitemradio', { name: /Minor/ }))
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith({ issueId: uuid(300), patch: { severity: 'minor' } }))
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('reassigns from the card', async () => {
    const onOpen = renderCard()
    await userEvent.click(screen.getByRole('button', { name: /Assignee: Dana Dev/ }))
    await userEvent.click(await screen.findByRole('option', { name: /Quinn QA/ }))
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith({ issueId: uuid(300), patch: { assignee_id: uuid(2) } }))
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('moves status from the card using allowed transitions only', async () => {
    const onOpen = renderCard()
    await userEvent.click(screen.getByRole('button', { name: /Status: QA Testing/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Ready for QA/ }))
    await waitFor(() => expect(transition).toHaveBeenCalledWith({ issueId: uuid(300), toStageId: uuid(21), comment: undefined }))
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('shows read-only priority and assignee when the user cannot edit', () => {
    renderCard(false)
    expect(screen.queryByRole('button', { name: /Priority:/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Assignee:/ })).not.toBeInTheDocument()
  })
})
