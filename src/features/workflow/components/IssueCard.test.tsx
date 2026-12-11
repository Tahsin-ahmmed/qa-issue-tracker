import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { issue, labels, members, renderWithProviders } from '@/test/render'
import { IssueCardView } from './IssueCard'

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

  it('marks unassigned issues', () => {
    renderWithProviders(<IssueCardView issue={issue({ assignee_id: null, label_ids: [] })} labels={new Map()} assignee={null} />)
    expect(screen.getAllByTitle('Unassigned').length).toBeGreaterThan(0)
  })
})
