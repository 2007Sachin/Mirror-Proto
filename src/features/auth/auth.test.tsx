// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ApiError } from '../../lib/api'

const authenticate = vi.fn()
vi.mock('../../lib/api', async orig => {
  const actual = await orig<typeof import('../../lib/api')>()
  return { ...actual, authApi: { ...actual.authApi, authenticate: (...args: unknown[]) => authenticate(...args) } }
})
import SignIn from './SignIn'
import AccountMenu from './AccountMenu'

beforeEach(() => authenticate.mockReset())
afterEach(cleanup)

function fillCredentials() {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test password' } })
}

describe('SignIn', () => {
  it('submits a password login and refreshes the session', async () => {
    const onAuthenticated = vi.fn()
    authenticate.mockResolvedValue({ confirmationRequired: false })
    render(<SignIn onAuthenticated={onAuthenticated} />)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledTimes(1))
    expect(authenticate).toHaveBeenCalledWith('login', 'me@example.com', 'test password')
    expect(screen.getByRole('link', { name: /create an account/i }).getAttribute('href')).toBe('/signup')
  })

  it('creates an account and shows confirmation instructions when required', async () => {
    const onAuthenticated = vi.fn()
    authenticate.mockResolvedValue({ confirmationRequired: true })
    render(<SignIn mode="signup" onAuthenticated={onAuthenticated} />)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeTruthy()
    expect(authenticate).toHaveBeenCalledWith('signup', 'me@example.com', 'test password')
    expect(onAuthenticated).not.toHaveBeenCalled()
  })

  it('shows an invalid credentials error', async () => {
    authenticate.mockRejectedValueOnce(new ApiError(401, 'The email or password is incorrect.', null))
    render(<SignIn onAuthenticated={() => undefined} />)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/incorrect/)
  })
})

describe('AccountMenu', () => {
  it('shows the email and signs out', () => {
    const out = vi.fn()
    render(<AccountMenu email="me@example.com" onSignOut={out} />)
    expect(screen.queryByText('me@example.com')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Account' }))
    expect(screen.getByText('me@example.com')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Alex Morgan/)
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(out).toHaveBeenCalledTimes(1)
  })
})
