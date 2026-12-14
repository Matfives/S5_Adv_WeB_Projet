/* eslint-env browser */
const API_BASE = process.env.VUE_APP_API_URL || 'http://localhost:9000'

export async function fetchDashboard({ startDate, endDate }, signal) {
  const query = new URLSearchParams()
  if (startDate) query.set('startDate', startDate)
  if (endDate) query.set('endDate', endDate)
  const response = await fetch(`${API_BASE}/api/statistics/dashboard?${query}`, {
    credentials: 'include', cache: 'no-store', signal
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error((data && data.error) || `Statistics request failed (HTTP ${response.status}).`)
    error.status = response.status
    throw error
  }
  if (!data || !data.overview) throw new Error('The statistics response is incomplete.')
  return data
}
