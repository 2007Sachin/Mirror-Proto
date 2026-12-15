import { useId, useState, type FormEvent } from 'react'
import '../../landing.css'
import './auth.css'
import { ApiError, authApi, isNeonStaging } from '../../lib/api'
import { LiveOrb } from '../../components/LiveOrb'

interface Props {
  mode?: 'login' | 'signup' | 'recover' | 'reset'
  onAuthenticated: () => void
  onBack?: () => void
}

export default function SignIn({ mode = 'login', onAuthenticated, onBack }: Props) {
  const id = useId()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [resetToken, setResetToken] = useState(() => {
    if (mode !== 'reset' || !isNeonStaging()) return ''
    const url = new URL(window.location.href)
    const token = url.searchParams.has('error') ? '' : (url.searchParams.get('token') ?? '')
    if (url.searchParams.has('token') || url.searchParams.has('error')) {
      url.searchParams.delete('token')
      url.searchParams.delete('error')
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    }
    return token
  })
  const [confirmEmail, setConfirmEmail] = useState(false)
  const [passwordUpdated, setPasswordUpdated] = useState(false)
  const [error, setError] = useState<string | null>(() =>
    mode === 'login' && new URLSearchParams(window.location.search).get('auth') === 'failed'
      ? 'That email link has expired or is invalid. Try signing in or request a new password setup link.'
      : mode === 'reset' && isNeonStaging() && !resetToken
        ? 'That password link is invalid or expired. Request a new link and try again.'
        : null,
  )
  const [busy, setBusy] = useState(false)
  const next = new URLSearchParams(window.location.search).get('next') === '/rehearsals' ? '/rehearsals' : undefined
  const authHref = (path: '/login' | '/signup') => next ? `${path}?next=${next}` : path
  const signup = mode === 'signup'
  const recover = mode === 'recover'
  const reset = mode === 'reset'
  const label = { login: 'Sign in', signup: 'Create account', recover: 'Send setup link', reset: 'Save password' }[mode]
  const heading = { login: 'Sign in to MIRROR', signup: 'Create your MIRROR account', recover: 'Set up or reset your password', reset: 'Choose a new password' }[mode]

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      if (recover) {
        await authApi.recoverPassword(email.trim())
        setConfirmEmail(true)
        return
      }
      if (reset) {
        if (isNeonStaging()) await authApi.setPassword(password, resetToken)
        else { await authApi.setPassword(password); onAuthenticated(); return }
        setPassword('')
        setResetToken('')
        setPasswordUpdated(true)
        return
      }
      const action = signup ? 'signup' : 'login'
      const result = next
        ? await authApi.authenticate(action, email.trim(), password, next)
        : await authApi.authenticate(action, email.trim(), password)
      if (result.confirmationRequired) {
        setPassword('')
        setConfirmEmail(true)
      } else {
        onAuthenticated()
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'We could not complete your request. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mirror-landing auth-split">
      <div className="auth-split__form"><main className="auth-card" aria-labelledby={`${id}-h`}>
        {passwordUpdated ? (
          <>
            <h1 id={`${id}-h`}>Password saved</h1>
            <p role="status">Your password is ready. Sign in with it to continue.</p>
            <a className="auth-link" href={authHref('/login')}>Back to sign in</a>
          </>
        ) : confirmEmail ? (
          <>
            <h1 id={`${id}-h`}>Check your email</h1>
            <p role="status">If we sent {recover ? 'a password setup email' : 'a confirmation email'} to <strong>{email.trim()}</strong>, open it in this browser.</p>
            <a className="auth-link" href={authHref('/login')}>Back to sign in</a>
          </>
        ) : (
          <>
            <h1 id={`${id}-h`}>{heading}</h1>
            {reset && !resetToken && <p role="status">Request a new password setup link to continue.</p>}
            <form onSubmit={submit}>
              {!reset && <>
                <label htmlFor={`${id}-email`}>Email</label>
                <input id={`${id}-email`} type="email" autoComplete="email" autoFocus required
                  maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />
              </>}
              {!recover && <>
                <label htmlFor={`${id}-password`}>Password</label>
                <input id={`${id}-password`} type="password" autoComplete={signup || reset ? 'new-password' : 'current-password'}
                  required minLength={signup || reset ? 8 : undefined} maxLength={72} value={password}
                  aria-describedby={signup || reset ? `${id}-password-hint` : undefined}
                  onChange={e => setPassword(e.target.value)} />
                {(signup || reset) && <p id={`${id}-password-hint`}>Use at least 8 characters.</p>}
              </>}
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button type="submit" className="auth-primary" disabled={busy || (reset && isNeonStaging() && !resetToken)}>{busy ? 'Please wait...' : label}</button>
            </form>
            {mode === 'login' && <a className="auth-link" href="/forgot-password">Set up or reset your password</a>}
            {!reset && <a className="auth-link" href={authHref(mode === 'login' ? '/signup' : '/login')}>
              {mode === 'login' ? 'New to MIRROR? Create an account' : 'Back to sign in'}
            </a>}
          </>
        )}
        {onBack && <button type="button" className="auth-link" onClick={onBack}>Back to the start</button>}
      </main></div>
      <aside className="auth-split__side" aria-hidden="true">
        <div className="auth-split__tile"><div className="auth-split__orb"><LiveOrb state="idle" /></div></div>
        <p className="auth-split__note"><b>Practice that stays yours.</b>Say your answers out loud, then read calm notes on what to strengthen.</p>
      </aside>
    </div>
  )
}
