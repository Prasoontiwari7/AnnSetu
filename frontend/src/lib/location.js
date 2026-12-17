const REGION = import.meta.env.VITE_LOCATION_REGION || 'ap-south-1'
const API_KEY = import.meta.env.VITE_LOCATION_API_KEY || ''

const PLACES_URL = `https://places.geo.${REGION}.amazonaws.com/v2`
const ROUTES_URL = `https://routes.geo.${REGION}.amazonaws.com/v2`

function requireLocationKey() {
  if (!API_KEY) {
    throw new Error('VITE_LOCATION_API_KEY is not configured.')
  }
  return API_KEY
}

async function locationPost(baseUrl, path, body) {
  const key = requireLocationKey()
  const res = await fetch(`${baseUrl}${path}?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.message || data.Message || `Location request failed (${res.status})`)
  }
  return data
}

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
  const data = await locationPost(PLACES_URL, '/reverse-geocode', {
    QueryPosition: [lng, lat],
    MaxResults: 1,
  })
  const item = data.ResultItems?.[0]
  if (!item) {
    return {
      title: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      neighborhood: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      address: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      position: [lng, lat],
    }
  }
  const addr = item.Address || {}
  const area = [addr.District || addr.SubDistrict, addr.Locality].filter(Boolean).join(', ')
  return {
    title: item.Title,
    neighborhood: area || item.Title,
    address: addr.Label || item.Title,
    position: item.Position || [lng, lat],
  }
}

export async function geocodeAddress(queryText) {
  const data = await locationPost(PLACES_URL, '/geocode', {
    QueryText: queryText.trim(),
    MaxResults: 1,
    BiasPosition: [77.209, 22.9734],
  })
  const item = data.ResultItems?.[0]
  if (!item?.Position) {
    throw new Error(`Could not locate "${queryText}". Try adding city or pincode.`)
  }
  return {
    title: item.Title,
    position: item.Position,
  }
}

export async function suggestAddresses(queryText, biasPosition = [77.209, 22.9734]) {
  if (!queryText || queryText.trim().length < 3 || !API_KEY) return []
  const data = await locationPost(PLACES_URL, '/suggest', {
    QueryText: queryText.trim(),
    BiasPosition: biasPosition,
    MaxResults: 4,
    AdditionalFeatures: ['Core'],
  })
  return (data.ResultItems || [])
    .filter((item) => item.Place?.Position)
    .map((item) => ({
      id: item.Place.PlaceId || item.Title,
      title: item.Title,
      position: item.Place.Position,
    }))
}

export async function calculateCommuteRoute(originPos, destPos, travelMode = 'Car') {
  const data = await locationPost(ROUTES_URL, '/routes', {
    Origin: originPos,
    Destination: destPos,
    TravelMode: travelMode,
    LegGeometryFormat: 'Simple',
  })
  const route = data.Routes?.[0]
  if (!route) {
    throw new Error('No commute route found between these two locations.')
  }
  const distanceMeters = route.Summary?.Distance || 0
  const durationSeconds = route.Summary?.Duration || 0
  const polyline = route.Legs?.[0]?.Geometry?.LineString || [originPos, destPos]

  return {
    distanceKm: (distanceMeters / 1000).toFixed(1),
    durationMin: Math.max(1, Math.round(durationSeconds / 60)),
    polyline,
    origin: originPos,
    destination: destPos,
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
