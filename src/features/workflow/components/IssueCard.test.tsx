import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import type { ReactNode } from 'react'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { issue, labels, members, renderWithProviders } from '@/test/render'
import { DraggableIssueCard, IssueCardView } from './IssueCard'

// Same activation rule as the board: a drag starts only after moving 6px, so a plain click opens the issue.
function Board({ children }: { children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  return <DndContext sensors={sensors}>{children}</DndContext>
}

describe('IssueCardView', () => {
  it('shows key, title, priority, severity, labels and assignee', () => {
    renderWithProviders(
      <IssueCardView issue={issue()} labels={new Map(labels.map((l) => [l.id, l]))} assignee={members[0].profile} />,
    )
    expect(screen.getByRole('link', { name: 'WEB-0007' })).toHaveAttribute('href', '/issues/WEB-0007')
    expect(screen.getByText('Login button does nothing')).toBeInTheDocument()
    expect(screen.getByText('High')).toBeInTheDocument()
    expect(screen.getByTitle('Severity: Critical')).toBeInTheDocument()
    expect(screen.getByText('UI')).toBeInTheDocument()
    expect(screen.getAllByTitle('Dana Dev').length).toBeGreaterThan(0)
  })

  it('shows only the chosen display properties', () => {
    renderWithProviders(
      <IssueCardView issue={issue()} labels={new Map(labels.map((l) => [l.id, l]))} assignee={members[0].profile} display={new Set(['priority'])} />,
    )
    expect(screen.getByText('High')).toBeInTheDocument()
    expect(screen.getByText('Login button does nothing')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'WEB-0007' })).not.toBeInTheDocument()
    expect(screen.queryByText('UI')).not.toBeInTheDocument()
    expect(screen.queryByTitle('Severity: Critical')).not.toBeInTheDocument()
    expect(screen.queryByTitle('Dana Dev')).not.toBeInTheDocument()
  })

  it('marks unassigned issues', () => {
    renderWithProviders(<IssueCardView issue={issue({ assignee_id: null, label_ids: [] })} labels={new Map()} assignee={null} />)
    expect(screen.getAllByTitle('Unassigned').length).toBeGreaterThan(0)
  })

  it('opens the issue when the card is clicked, but not when the key link is clicked', async () => {
    const onOpen = vi.fn()
    renderWithProviders(
      <Board>
        <DraggableIssueCard issue={issue()} labels={new Map()} assignee={null} draggable onOpen={onOpen} />
      </Board>,
    )
    await userEvent.click(screen.getByText('Login button does nothing'))
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ issue_key: 'WEB-0007' }))
    onOpen.mockClear()
    await userEvent.click(screen.getByRole('link', { name: 'WEB-0007' }))
    expect(onOpen).not.toHaveBeenCalled()
  })
})
