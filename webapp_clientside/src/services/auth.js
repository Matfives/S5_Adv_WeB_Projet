/* eslint-env browser */
import { clearOrderDraft } from './orderDraft'
import { reactive, readonly } from 'vue'

const API_BASE = process.env.VUE_APP_API_URL || 'http://localhost:9000'

const session = reactive({
  isAuthenticated: false,
  currentUser: null,
  role: 'visitor' // 'visitor' | 'customer' | 'admin'
})

export const authState = readonly(session)

// Garde une promesse unique pour savoir quand la session initiale a été vérifiée
let initialCheckPromise = null

function mapRoleForRouter(backendRole) {
  const r = String(backendRole || '').trim().toLowerCase()
  if (r === 'admin' || r === 'administrator') return 'admin'
  if (r === 'client' || r === 'customer') return 'customer'
  return 'visitor'
}

function setSession({ isAuthenticated, user, role }) {
  session.isAuthenticated = Boolean(isAuthenticated)
  session.currentUser = user || null
  session.role = isAuthenticated ? mapRoleForRouter(role) : 'visitor'
}

export async function login(email, password) {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ email, password })
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error || 'Login failed.')
  }

  setSession({
    isAuthenticated: true,
    user: data.user,
    role: data.role
  })

  return data.user
}

export async function register(payload) {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload)
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error || 'Registration failed.')
  }

  setSession({
    isAuthenticated: true,
    user: data.user,
    role: data.role
  })

  return data.user
}

export async function logout() {
  try {
    const response = await fetch(`${API_BASE}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include'
    })
    if (!response.ok) throw new Error('Sign out failed.')
  } catch {
    window.alert('Unable to sign out. Check your connection and try again.')
    return false
  }
  setSession({ isAuthenticated: false, user: null, role: 'visitor' })
  clearOrderDraft()
  return true
}

export function restoreSession(refresh = false) {
  if (initialCheckPromise && !refresh) return initialCheckPromise

  initialCheckPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/me`, {
        credentials: 'include'
      })
      if (!res.ok) {
        setSession({ isAuthenticated: false, user: null, role: 'visitor' })
        return
      }
      const data = await res.json()
      setSession({
        isAuthenticated: data.isAuthenticated,
        user: data.user,
        role: data.role
      })
    } catch {
      setSession({ isAuthenticated: false, user: null, role: 'visitor' })
    }
  })()

  return initialCheckPromise
}
