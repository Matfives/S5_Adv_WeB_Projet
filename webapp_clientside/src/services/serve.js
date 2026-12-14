/* eslint-env browser */
const base = (process.env.VUE_APP_API_URL || 'http://localhost:9000') + '/api/serve'

export function assignmentPath({ staffId, customerId }) {
  return '/' + encodeURIComponent(staffId) + '/' + encodeURIComponent(customerId)
}

export async function serveRequest(path = '', method = 'GET', body) {
  const response = await fetch(base + path, {
    method,
    credentials: 'include',
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  })
  if (response.status === 204) return
  const data = await response.json().catch(() => null)
  if (response.status === 409) throw new Error('This staff member is already assigned to this customer.')
  if (response.status === 401) throw new Error('Your session has expired. Please sign in again.')
  if (!response.ok || !data) throw new Error((data && data.error) || 'Unable to load service assignments.')
  return data
}
