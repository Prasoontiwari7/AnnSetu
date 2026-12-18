const REGION = import.meta.env.VITE_COGNITO_REGION || 'ap-south-1'
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID || ''
const COGNITO_ENDPOINT = `https://cognito-idp.${REGION}.amazonaws.com/`
const SESSION_KEY = 'annsetu_cognito_session'

function decodeJwtPayload(token) {
  try {
    const part = token.split('.')[1]
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    )
    return JSON.parse(json)
  } catch {
    return null
  }
}

async function cognitoRequest(action, payload) {
  if (!CLIENT_ID) {
    throw new Error('VITE_COGNITO_CLIENT_ID is not configured.')
  }
  const res = await fetch(COGNITO_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-amz-json-1.1',
      'X-Amz-Target': `AWSCognitoIdentityProviderService.${action}`,
    },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.message || data.__type || 'Authentication request failed.')
  }
  return data
}

export function getStoredSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.idToken) return null
    // Backward compatibility: older accounts may have read-only Cognito
    // custom:role attributes, so hydrate the role from the client-side
    // preference stored per email.
    if (!parsed.user?.role && parsed.user?.email) {
      const pref = getStoredRolePreference(parsed.user.email)
      if (pref) parsed.user.role = pref
    }
    return parsed
  } catch {
    return null
  }
}

function saveSession(authResult) {
  const existing = getStoredSession()
  const idToken = authResult.IdToken
  const claims = decodeJwtPayload(idToken)
  const session = {
    idToken,
    accessToken: authResult.AccessToken,
    refreshToken: authResult.RefreshToken || existing?.refreshToken || '',
    expiresAt: Date.now() + (authResult.ExpiresIn || 3600) * 1000,
    user: {
      sub: claims?.sub || '',
      email: claims?.email || '',
      name: claims?.name || (claims?.email ? claims.email.split('@')[0] : ''),
      role: claims?.['custom:role'] || '',
    },
  }
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  notifyListeners(session)
  return session
}

export function clearSession() {
  sessionStorage.removeItem(SESSION_KEY)
  notifyListeners(null)
}

export function openSignInModal(mode = 'signin') {
  window.dispatchEvent(new CustomEvent('annsetu:open-signin', { detail: { mode } }))
}

const listeners = new Set()
function notifyListeners(session) {
  listeners.forEach((fn) => fn(session))
}

export function subscribeAuth(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// ---------------------------------------------------------------------------
// Workspace role preference persistence.
// The role can also be set locally (localStorage keyed by user email) so
// accounts with read-only Cognito custom:role attributes still get a role.
// ---------------------------------------------------------------------------

const ROLE_PREFS_KEY = 'annsetu_role_prefs'

function readRolePrefs() {
  try {
    return JSON.parse(localStorage.getItem(ROLE_PREFS_KEY) || '{}')
  } catch {
    return {}
  }
}

export function getStoredRolePreference(email) {
  if (!email) return ''
  const prefs = readRolePrefs()
  return prefs[email] || ''
}

export function storeRolePreference(email, role) {
  if (!email || !role) return
  const prefs = readRolePrefs()
  prefs[email] = role
  try {
    localStorage.setItem(ROLE_PREFS_KEY, JSON.stringify(prefs))
  } catch {}
}

export function setSessionRole(session, role) {
  if (!session?.user?.email) return session
  storeRolePreference(session.user.email, role)
  session.user.role = role
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  } catch {}
  notifyListeners(session)
  return session
}

export async function signInWithPassword(email, password) {
  const data = await cognitoRequest('InitiateAuth', {
    AuthFlow: 'USER_PASSWORD_AUTH',
    ClientId: CLIENT_ID,
    AuthParameters: {
      USERNAME: email.trim(),
      PASSWORD: password,
    },
  })
  if (!data.AuthenticationResult?.IdToken) {
    throw new Error(
      data.ChallengeName
        ? `Unsupported auth challenge: ${data.ChallengeName}`
        : 'Sign-in did not return tokens.'
    )
  }
  return saveSession(data.AuthenticationResult)
}

export async function signUpWithEmail(email, password, username = '', role = '') {
  const attributes = [{ Name: 'email', Value: email.trim() }]
  const displayName = username.trim() || email.trim().split('@')[0]
  if (displayName) {
    attributes.push({ Name: 'name', Value: displayName.slice(0, 64) })
  }
  if (role) {
    attributes.push({ Name: 'custom:role', Value: role })
  }
  return cognitoRequest('SignUp', {
    ClientId: CLIENT_ID,
    Username: email.trim(),
    Password: password,
    UserAttributes: attributes,
  })
}

export async function confirmSignUpCode(email, code) {
  return cognitoRequest('ConfirmSignUp', {
    ClientId: CLIENT_ID,
    Username: email.trim(),
    ConfirmationCode: code.trim(),
  })
}

export async function resendConfirmationCode(email) {
  return cognitoRequest('ResendConfirmationCode', {
    ClientId: CLIENT_ID,
    Username: email.trim(),
  })
}

export async function getValidIdToken() {
  const session = getStoredSession()
  if (!session) return null

  if (Date.now() < (session.expiresAt || 0) - 60_000) {
    return session.idToken
  }

  if (!session.refreshToken) {
    clearSession()
    return null
  }

  try {
    const data = await cognitoRequest('InitiateAuth', {
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      ClientId: CLIENT_ID,
      AuthParameters: {
        REFRESH_TOKEN: session.refreshToken,
      },
    })
    if (data.AuthenticationResult?.IdToken) {
      const updated = saveSession(data.AuthenticationResult)
      return updated.idToken
    }
  } catch {
    clearSession()
  }
  return null
}
