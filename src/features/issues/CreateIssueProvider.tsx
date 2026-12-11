import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { CreateIssueDialog } from './components/CreateIssueDialog'

type OpenCreateIssue = (projectId?: string | null) => void

const CreateIssueContext = createContext<OpenCreateIssue>(() => {})

/** Hosts the global "New issue" dialog. Press C anywhere (outside a text field) to open it. */
export function CreateIssueProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; projectId?: string | null }>({ open: false })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'c' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], [role="listbox"]')) return
      e.preventDefault()
      setState({ open: true })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <CreateIssueContext.Provider value={(projectId) => setState({ open: true, projectId })}>
      {children}
      <CreateIssueDialog
        open={state.open}
        initialProjectId={state.projectId}
        onOpenChange={(open) => setState((prev) => ({ ...prev, open }))}
      />
    </CreateIssueContext.Provider>
  )
}

export function useOpenCreateIssue() {
  return useContext(CreateIssueContext)
}
