import { clearSession, getValidIdToken } from './auth.js'

const BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

export const FOOD_TYPE_OPTIONS = [
  { value: 'hot_cooked', label: 'Hot cooked food', shelfHours: 4 },
  { value: 'sweets_dairy', label: 'Sweets and dairy', shelfHours: 12 },
  { value: 'packaged_groceries', label: 'Packaged groceries', shelfHours: 72 },
]

export function formatFoodType(value) {
  const match = FOOD_TYPE_OPTIONS.find((item) => item.value === value)
  return match ? match.label : value || 'Food donation'
}

export function formatSafeUntil(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function estimateUrgency(foodType, hoursSinceCooked, ambientTempC) {
  const option = FOOD_TYPE_OPTIONS.find((item) => item.value === foodType)
  const shelfHours = option ? option.shelfHours : 4
  const hours = Math.max(0, Number(hoursSinceCooked) || 0)
  const temp = Number(ambientTempC) || 20
  const tempFactor = 1 + Math.max(0, temp - 20) * 0.05
  const consumed = hours * tempFactor
  return Math.min(100, Math.round((consumed / shelfHours) * 100))
}

function requireApiUrl() {
  if (!BASE_URL) {
    throw new Error('VITE_API_URL is not configured. Check your environment settings.')
  }
  return BASE_URL
}

async function requestJson(path, options = {}) {
  const base = requireApiUrl()
  const token = await getValidIdToken()
  if (!token) {
    const err = new Error('Please sign in to access AnnSetu donations.')
    err.status = 401
    throw err
  }

  const headers = {
    ...(options.headers || {}),
    Authorization: `Bearer ${token}`,
  }

  const response = await fetch(`${base}${path}`, { ...options, headers })
  const text = await response.text()
  let data = {}
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = { message: text }
    }
  }

  if (response.status === 401) {
    clearSession()
    const err = new Error('Your session expired. Please sign in again.')
    err.status = 401
    throw err
  }

  if (!response.ok) {
    const msg =
      data?.error?.message ||
      (typeof data?.error === 'string' ? data.error : null) ||
      data?.message ||
      `Request failed (${response.status})`
    const err = new Error(msg)
    err.status = response.status
    throw err
  }
  return data
}

export async function postJson(path, body) {
  return requestJson(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export async function listDonations(status = 'OPEN') {
  if (status === 'ALL') {
    const [openRes, claimedRes, deliveredRes] = await Promise.all([
      requestJson('/donations?status=OPEN'),
      requestJson('/donations?status=CLAIMED'),
      requestJson('/donations?status=DELIVERED'),
    ])
    return [
      ...(openRes.donations || []),
      ...(claimedRes.donations || []),
      ...(deliveredRes.donations || []),
    ]
  }
  const data = await requestJson(`/donations?status=${encodeURIComponent(status)}`)
  return data.donations || []
}

export async function createDonation(payload) {
  return requestJson('/donations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function claimDonation(donationId) {
  return requestJson(`/donations/${encodeURIComponent(donationId)}/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
}

export async function deliverDonation(donationId) {
  return requestJson(`/donations/${encodeURIComponent(donationId)}/deliver`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
}

export async function releaseDonation(donationId) {
  return requestJson(`/donations/${encodeURIComponent(donationId)}/release`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
}

export async function cancelDonation(donationId) {
  return requestJson(`/donations/${encodeURIComponent(donationId)}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
}

export async function uploadDonationPhoto(file) {
  const { uploadUrl, imageKey } = await requestJson(
    `/upload-url?filename=${encodeURIComponent(file.name)}`
  )
  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  })
  if (!putRes.ok) {
    throw new Error(`Photo upload failed (${putRes.status})`)
  }
  return imageKey
}

export async function askChefBot(question, context = {}) {
  return requestJson('/chefbot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, ...context }),
  })
}

export async function updateDonationLocation(id, { lat, lng }) {
  return requestJson(`/donations/${encodeURIComponent(id)}/location`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lat: lat, lng: lng }),
  })
}
