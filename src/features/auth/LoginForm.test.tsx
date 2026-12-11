import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/render'
import { LoginForm } from './LoginForm'

describe('LoginForm', () => {
  it('validates input before submitting', async () => {
    const onSubmit = vi.fn()
    renderWithProviders(<LoginForm onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText('Email'), 'not-an-email')
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument()
    expect(screen.getByText('Password is required')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits normalized credentials', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    renderWithProviders(<LoginForm onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText('Email'), '  QA@Example.com ')
    await userEvent.type(screen.getByLabelText('Password'), 'secret123')
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ email: 'qa@example.com', password: 'secret123' }))
  })

  it('shows server errors', async () => {
    renderWithProviders(<LoginForm onSubmit={vi.fn().mockRejectedValue(Object.assign(new Error('Incorrect email or password.'), { name: 'AppError' }))} />)
    await userEvent.type(screen.getByLabelText('Email'), 'qa@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'wrong')
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.')
  })
})
