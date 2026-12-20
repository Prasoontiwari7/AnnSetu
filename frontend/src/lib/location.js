import { postJson } from './api.js'

const DEFAULT_BIAS_POSITION = [77.209, 22.9734]

export function getCurrentBrowserPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve([pos.coords.longitude, pos.coords.latitude])
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission denied. Allow GPS access or enter an address.'))
        } else {
          reject(new Error('Could not read GPS coordinates. Try entering your address.'))
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    )
  })
}

export async function reverseGeocode(lng, lat) {
  const label = `${lat.toFixed(4)}, ${lng.toFixed(4)}`
  return {
    title: label,
    neighborhood: label,
    address: label,
    position: [lng, lat],
  }
}

export async function geocodeAddress(queryText) {
  const data = await postJson('/location/search', {
    QueryText: queryText.trim(),
    BiasPosition: DEFAULT_BIAS_POSITION,
  })
  const place = data.places?.[0]
  if (!place?.position) {
    throw new Error(`Could not locate "${queryText}". Try adding city or pincode.`)
  }
  return {
    title: place.label || place.address,
    position: place.position,
  }
}

export async function suggestAddresses(queryText, biasPosition = DEFAULT_BIAS_POSITION) {
  if (!queryText || queryText.trim().length < 3) return []
  const payload = { QueryText: queryText.trim() }
  if (biasPosition) payload.BiasPosition = biasPosition
  const data = await postJson('/location/search', payload)
  return (data.places || [])
    .filter((place) => place.position)
    .map((place) => ({
      id: place.placeId || place.label,
      title: place.label || place.address,
      position: place.position,
    }))
}

export async function calculateCommuteRoute(originPos, destPos, travelMode = 'Car') {
  const data = await postJson('/location/route', {
    Origin: originPos,
    Destination: destPos,
    TravelMode: travelMode,
  })
  const polyline =
    Array.isArray(data.polyline) && data.polyline.length >= 2
      ? data.polyline
      : [originPos, destPos]

  return {
    distanceKm: Number(data.distanceKm || 0).toFixed(1),
    durationMin: Math.max(1, Math.round(Number(data.durationMin) || 0)),
    polyline,
    origin: data.origin || originPos,
    destination: data.destination || destPos,
  }
}

export function formatCoordsTag(lng, lat) {
  return `(${lat.toFixed(4)}, ${lng.toFixed(4)})`
}

export function extractCoordsFromText(text) {
  if (!text) return null
  const match = text.match(/\((-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\)/)
  if (!match) return null
  const lat = Number(match[1])
  const lng = Number(match[2])
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  return [lng, lat]
}

export function formatAreaLabel(location) {
  if (!location) return '—'
  const original = String(location).trim()
  if (!original) return '—'

  let text = original
  const pairs = []
  const collect = (lat, lng) => {
    const pair = [Number(lat), Number(lng)]
    if (
      !Number.isNaN(pair[0]) &&
      !Number.isNaN(pair[1]) &&
      Math.abs(pair[0]) <= 90 &&
      Math.abs(pair[1]) <= 180
    ) {
      pairs.push(pair)
    }
  }

  text = text.replace(/\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/g, (_m, lat, lng) => {
    collect(lat, lng)
    return ' '
  })

  text = text.replace(
    /(^|\s)(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)(?=\s|$)/g,
    (_m, pre, lat, lng) => {
      collect(lat, lng)
      return pre
    }
  )

  if (!pairs.length) return original

  const label = text.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()

  const unique = []
  for (const pair of pairs) {
    if (!unique.some((q) => Math.abs(q[0] - pair[0]) < 1e-4 && Math.abs(q[1] - pair[1]) < 1e-4)) {
      unique.push(pair)
    }
  }

  const coordText = unique.map(([lat, lng]) => `${lat.toFixed(4)}, ${lng.toFixed(4)}`).join(' · ')
  return label ? `${label} (${coordText})` : coordText
}