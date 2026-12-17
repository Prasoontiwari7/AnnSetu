import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  clearSession,
  confirmSignUpCode,
  getStoredSession,
  resendConfirmationCode,
  signInWithPassword,
  signUpWithEmail,
  subscribeAuth,
} from '../lib/auth.js'
import { BrandMark } from './Icons.jsx'
import './Navbar.css'

export default function Navbar() {
  const location = useLocation()
  const menuRef = useRef(null)
  const menuButtonRef = useRef(null)
  const dialogRef = useRef(null)

  const [menuOpen, setMenuOpen] = useState(false)
  const [session, setSession] = useState(getStoredSession)

  const [mode, setMode] = useState('signin') // 'signin' | 'signup' | 'confirm'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [authInfo, setAuthInfo] = useState('')

  useEffect(() => subscribeAuth(setSession), [])

  useEffect(() => {
    const onOpen = () => {
      setAuthError('')
      setAuthInfo('')
      dialogRef.current?.showModal()
    }
    window.addEventListener('annsetu:open-signin', onOpen)
    return () => window.removeEventListener('annsetu:open-signin', onOpen)
  }, [])

  useEffect(() => {
    if (!menuOpen) return undefined
    const onPointerDown = (event) => {
      if (!menuRef.current?.contains(event.target) && !menuButtonRef.current?.contains(event.target)) {
        setMenuOpen(false)
      }
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuButtonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  function handleOpenAuth() {
    setAuthError('')
    setAuthInfo('')
    setMode('signin')
    dialogRef.current?.showModal()
  }

  async function handleSignIn(event) {
    event.preventDefault()
    setBusy(true)
    setAuthError('')
    setAuthInfo('')
    try {
      await signInWithPassword(email, password)
      setPassword('')
      dialogRef.current?.close()
    } catch (err) {
      if (err.message?.toLowerCase().includes('not confirmed')) {
        setMode('confirm')
        setAuthInfo('Your account needs email verification. Enter the code sent to your email.')
      } else {
        setAuthError(err.message || 'Sign in failed.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleSignUp(event) {
    event.preventDefault()
    setBusy(true)
    setAuthError('')
    setAuthInfo('')
    try {
      const res = await signUpWithEmail(email, password)
      if (res.UserConfirmed) {
        await signInWithPassword(email, password)
        setPassword('')
        dialogRef.current?.close()
      } else {
        setMode('confirm')
        setAuthInfo(`Verification code sent to ${email.trim()}.`)
      }
    } catch (err) {
      setAuthError(err.message || 'Sign up failed.')
    } finally {
      setBusy(false)
    }
  }

  async function handleConfirm(event) {
    event.preventDefault()
    setBusy(true)
    setAuthError('')
    setAuthInfo('')
    try {
      await confirmSignUpCode(email, code)
      if (password) {
        await signInWithPassword(email, password)
        setPassword('')
        setCode('')
        dialogRef.current?.close()
      } else {
        setMode('signin')
        setCode('')
        setAuthInfo('Email confirmed. Please sign in.')
      }
    } catch (err) {
      setAuthError(err.message || 'Invalid confirmation code.')
    } finally {
      setBusy(false)
    }
  }

  async function handleResendCode() {
    setBusy(true)
    setAuthError('')
    setAuthInfo('')
    try {
      await resendConfirmationCode(email)
      setAuthInfo(`A new verification code was sent to ${email.trim()}.`)
    } catch (err) {
      setAuthError(err.message || 'Could not resend code.')
    } finally {
      setBusy(false)
    }
  }

  const displayEmail = session?.user?.email
    ? session.user.email.split('@')[0]
    : ''

  return (
    <>
      <div className="site-nav-wrap">
          <header className="site-nav">
          <Link className="wordmark" to="/">
            <BrandMark size={24} />
            AnnSetu
            <span className="wordmark-dot" aria-hidden="true" />
          </Link>

        <nav
          id="primary-menu"
          className="nav-links"
          aria-label="Primary"
          ref={menuRef}
          data-open={menuOpen || undefined}
        >
          <Link
            to="/donate"
            aria-current={location.pathname === '/donate' ? 'page' : undefined}
            onClick={() => setMenuOpen(false)}
          >
            Donate food
          </Link>
          <Link
            to="/donations?status=OPEN"
            aria-current={
              location.pathname === '/donations' && location.search !== '?status=CLAIMED'
                ? 'page'
                : undefined
            }
            onClick={() => setMenuOpen(false)}
          >
            NGOs
          </Link>
          <Link
            to="/donations?status=CLAIMED"
            aria-current={
              location.pathname === '/donations' && location.search === '?status=CLAIMED'
                ? 'page'
                : undefined
            }
            onClick={() => setMenuOpen(false)}
          >
            Volunteers
          </Link>
          <a href="/#how-it-works" onClick={() => setMenuOpen(false)}>
            How it works
          </a>
        </nav>

        <div className="nav-end">
          {session ? (
            <button type="button" className="sign-in" onClick={handleOpenAuth}>
              <span className="user-avatar" aria-hidden="true">
                {displayEmail.slice(0, 1) || 'A'}
              </span>
              {displayEmail || 'Account'}
            </button>
          ) : (
            <button type="button" className="sign-in" onClick={handleOpenAuth}>
              Sign in
            </button>
          )}
          <button
            type="button"
            className="menu-button"
            ref={menuButtonRef}
            aria-expanded={menuOpen}
            aria-controls="primary-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="sr-only">{menuOpen ? 'Close menu' : 'Open menu'}</span>
            <span className="menu-icon" aria-hidden="true" />
          </button>
        </div>
      </header>
      </div>

      <dialog
        ref={dialogRef}
        className="identity-dialog"
        aria-labelledby="identity-dialog-title"
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current?.close()
        }}
      >
        <div className="identity-head">
          <h2 id="identity-dialog-title">
            {session
              ? 'Signed in to AnnSetu'
              : mode === 'signup'
                ? 'Create AnnSetu account'
                : mode === 'confirm'
                  ? 'Verify your email'
                  : 'Sign in to AnnSetu'}
          </h2>
          <button
            type="button"
            className="identity-close"
            onClick={() => dialogRef.current?.close()}
          >
            Close
          </button>
        </div>

        {session ? (
          <div className="identity-form">
            <p className="identity-sub">
              Signed in via Amazon Cognito as <strong>{session.user.email}</strong>.
            </p>
            <div className="identity-actions">
              <button
                type="button"
                className="identity-save"
                onClick={() => {
                  clearSession()
                  dialogRef.current?.close()
                }}
              >
                Sign out
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="identity-sub">
              {mode === 'signup'
                ? 'Use your email and a password (8+ chars with upper, lower, and number).'
                : mode === 'confirm'
                  ? 'Enter the 6-digit verification code emailed to you by Amazon Cognito.'
                  : 'Sign in with Amazon Cognito to post, claim, and deliver food donations.'}
            </p>

            {mode === 'signin' && (
              <form className="identity-form" onSubmit={handleSignIn}>
                <div className="identity-field">
                  <label htmlFor="auth-email">Email</label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
                <div className="identity-field">
                  <label htmlFor="auth-password">Password</label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>
                {authError && <div className="auth-msg is-error">{authError}</div>}
                {authInfo && <div className="auth-msg is-info">{authInfo}</div>}
                <div className="identity-actions">
                  <button
                    type="button"
                    className="identity-clear"
                    onClick={() => {
                      setAuthError('')
                      setAuthInfo('')
                      setMode('signup')
                    }}
                  >
                    Create account
                  </button>
                  <button type="submit" className="identity-save" disabled={busy}>
                    {busy ? 'Signing in...' : 'Sign in'}
                  </button>
                </div>
              </form>
            )}

            {mode === 'signup' && (
              <form className="identity-form" onSubmit={handleSignUp}>
                <div className="identity-field">
                  <label htmlFor="signup-email">Email</label>
                  <input
                    id="signup-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
                <div className="identity-field">
                  <label htmlFor="signup-password">Password</label>
                  <input
                    id="signup-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 chars, 1 upper, 1 number"
                  />
                </div>
                {authError && <div className="auth-msg is-error">{authError}</div>}
                {authInfo && <div className="auth-msg is-info">{authInfo}</div>}
                <div className="identity-actions">
                  <button
                    type="button"
                    className="identity-clear"
                    onClick={() => {
                      setAuthError('')
                      setAuthInfo('')
                      setMode('signin')
                    }}
                  >
                    Back to sign in
                  </button>
                  <button type="submit" className="identity-save" disabled={busy}>
                    {busy ? 'Creating...' : 'Create account'}
                  </button>
                </div>
              </form>
            )}

            {mode === 'confirm' && (
              <form className="identity-form" onSubmit={handleConfirm}>
                <div className="identity-field">
                  <label htmlFor="confirm-code">Verification code</label>
                  <input
                    id="confirm-code"
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="123456"
                  />
                </div>
                {authError && <div className="auth-msg is-error">{authError}</div>}
                {authInfo && <div className="auth-msg is-info">{authInfo}</div>}
                <div className="identity-actions">
                  <button
                    type="button"
                    className="identity-clear"
                    disabled={busy}
                    onClick={handleResendCode}
                  >
                    Resend code
                  </button>
                  <button type="submit" className="identity-save" disabled={busy}>
                    {busy ? 'Verifying...' : 'Verify & sign in'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </dialog>
    </>
  )
}
