import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { formatFoodType, listDonations, updateDonationLocation } from '../lib/api.js'
import { getStoredSession, subscribeAuth } from '../lib/auth.js'
import { closeModal } from '../lib/dialog.js'
import {
  calculateCommuteRoute,
  extractCoordsFromText,
  geocodeAddress,
  getCurrentBrowserPosition,
  reverseGeocode,
  suggestAddresses,
} from '../lib/location.js'
import './CommuteModal.css'
import { GpsPinIcon, RouteIcon } from './Icons.jsx'

const TRAVEL_MODES = [
  { value: 'Car', label: 'Car' },
  { value: 'Motorcycle', label: 'Two-wheeler' },
  { value: 'Walking', label: 'Walk' },
]

function isSamePosition(a, b) {
  if (!a || !b) return false
  return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6
}

export default function CommuteModal({ dialogRef, donation, onClose }) {
  const [originText, setOriginText] = useState('')
  const [originPos, setOriginPos] = useState(null)
  const [originSuggestions, setOriginSuggestions] = useState([])

  const [destText, setDestText] = useState('')
  const [destPos, setDestPos] = useState(null)

  const [travelMode, setTravelMode] = useState('Motorcycle')
  const [route, setRoute] = useState(null)
  const [busy, setBusy] = useState(false)
  const [gpsBusy, setGpsBusy] = useState(false)
  const [error, setError] = useState('')

  const [sharingLive, setSharingLive] = useState(false)
  const [liveUpdatedAt, setLiveUpdatedAt] = useState(null)
  const [liveMarkerPos, setLiveMarkerPos] = useState(null)
  const [liveError, setLiveError] = useState('')

  const [session, setSession] = useState(getStoredSession)

  const mapContainerRef = useRef(null)
  const mapRef = useRef(null)
  const layerGroupRef = useRef(null)

  useEffect(() => subscribeAuth(setSession), [])

  const isClaimant = Boolean(
    donation?.status === 'CLAIMED' &&
      session?.user?.sub &&
      donation.claimed_by_id &&
      session.user.sub === donation.claimed_by_id
  )

  // Initialize destination end from the donation whenever modal opens for a donation
  useEffect(() => {
    if (!donation) return
    setRoute(null)
    setError('')
    const rawDest = donation.exactAddress || donation.location || ''
    const cleanLabel = rawDest.replace(/\s*\([^)]*\)/g, '').trim()
    setDestText(cleanLabel || 'Enter pickup city / area')

    const embedded =
      extractCoordsFromText(donation.location) || extractCoordsFromText(donation.exactAddress)
    if (embedded) {
      setDestPos(embedded)
    } else if (cleanLabel) {
      setDestPos(null)
      geocodeAddress(cleanLabel)
        .then((res) => {
          setDestPos(res.position)
          setDestText(res.title)
        })
        .catch(() => {})
    } else {
      setDestPos(null)
    }
  }, [donation])

  // Recalculate commute route whenever both ends + travel mode are ready
  useEffect(() => {
    if (!originPos || !destPos) return
    if (isSamePosition(originPos, destPos)) {
      setRoute(null)
      setError('')
      return
    }
    let cancelled = false
    setBusy(true)
    setError('')
    calculateCommuteRoute(originPos, destPos, travelMode)
      .then((res) => {
        if (!cancelled) setRoute(res)
      })
      .catch((err) => {
        if (!cancelled) {
          setRoute(null)
          setError(err.message || 'Could not compute route.')
        }
      })
      .finally(() => {
        if (!cancelled) setBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [originPos, destPos, travelMode])

  // Auto-poll live location every 15s when viewing a CLAIMED donation
  useEffect(() => {
    if (!donation || donation.status !== 'CLAIMED') return
    const poll = async () => {
      try {
        const all = await listDonations('ALL')
        const fresh = all.find((d) => d.donationId === donation.donationId)
        if (!fresh) return
        if (fresh.liveLat && fresh.liveLng) {
          setLiveMarkerPos([fresh.liveLng, fresh.liveLat])
        }
        if (fresh.liveUpdatedAt) {
          const updatedDate = new Date(fresh.liveUpdatedAt)
          const diffSec = Math.round((Date.now() - updatedDate.getTime()) / 1000)
          setLiveUpdatedAt(diffSec >= 0 ? diffSec : null)
        }
      } catch (_) {
        // ignore
      }
    }
    poll()
    const interval = setInterval(poll, 15000)
    return () => clearInterval(interval)
  }, [donation])

  // Share live location when toggle is on: watchPosition throttled to ~12s
  useEffect(() => {
    if (!sharingLive || !donation || !isClaimant) return
    setLiveError('')
    let lastSend = 0
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now()
        if (now - lastSend < 12000) return
        lastSend = now
        const { latitude, longitude } = pos.coords
        setLiveMarkerPos([longitude, latitude])
        updateDonationLocation(donation.donationId, { lat: latitude, lng: longitude })
          .then(() => {
            setLiveError('')
            setLiveUpdatedAt(0)
          })
          .catch(() => {
            setLiveError('Could not share live location.')
          })
      },
      (err) => {
        setLiveError('Geolocation unavailable: ' + (err.message || err))
        setSharingLive(false)
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 }
    )
    return () => {
      if (watchId) navigator.geolocation.clearWatch(watchId)
    }
  }, [sharingLive, donation, isClaimant])

  // Inject global live-pulse keyframes + dark map tile filter if not already present
  useEffect(() => {
    const already = document.querySelector('style[data-live-pulse]')
    if (already) return
    const style = document.createElement('style')
    style.setAttribute('data-live-pulse', 'true')
    style.textContent = `
      @keyframes annsetu-live-pulse {
        0% { transform: scale(0.55); opacity: 0.9; }
        70% { transform: scale(1.35); opacity: 0; }
        100% { transform: scale(1.35); opacity: 0; }
      }
      .commute-map-container .leaflet-tile-pane {
        filter: invert(100%) hue-rotate(180deg) brightness(92%) contrast(90%);
      }
    `
    document.head.appendChild(style)
    return () => {
      if (style.parentNode) style.parentNode.removeChild(style)
    }
  }, [])

  const samePlace = isSamePosition(originPos, destPos)
  const zeroDistance = Boolean(route) && Number(route.distanceKm) === 0
  const showMap = !samePlace && !zeroDistance && Boolean(route?.polyline?.length >= 2)

  // Initialize / update Leaflet map whenever route or live marker changes
  useEffect(() => {
    if (!showMap || !mapContainerRef.current) return

    if (!mapRef.current) {
      mapRef.current = L.map(mapContainerRef.current, {
        zoomControl: true,
        attributionControl: true,
      })
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(mapRef.current)
      layerGroupRef.current = L.layerGroup().addTo(mapRef.current)
    }

    const map = mapRef.current
    const group = layerGroupRef.current
    group.clearLayers()

    // Convert [lng, lat] from AWS Location Service to [lat, lng] for Leaflet
    const latLngs = route.polyline.map(([lng, lat]) => [lat, lng])

    const polylineLayer = L.polyline(latLngs, {
      color: '#e86a33',
      weight: 5,
      opacity: 0.95,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(group)

    const startLatLng = latLngs[0]
    const endLatLng = latLngs[latLngs.length - 1]

    L.circleMarker(startLatLng, {
      radius: 8,
      color: '#ffffff',
      weight: 2,
      fillColor: '#f5f5f5',
      fillOpacity: 1,
    })
      .bindTooltip('You', { permanent: true, direction: 'top', offset: [0, -8] })
      .addTo(group)

    L.circleMarker(endLatLng, {
      radius: 9,
      color: '#ffffff',
      weight: 2,
      fillColor: '#e86a33',
      fillOpacity: 1,
    })
      .bindTooltip('Pickup', { permanent: true, direction: 'top', offset: [0, -10] })
      .addTo(group)

    if (liveMarkerPos && liveMarkerPos.length === 2) {
      L.circleMarker([liveMarkerPos[1], liveMarkerPos[0]], {
        radius: 9,
        color: '#ffffff',
        weight: 2,
        fillColor: sharingLive ? '#2e7d32' : '#e86c00',
        fillOpacity: 1,
      })
        .bindTooltip('Volunteer (Live)', { direction: 'top', offset: [0, -8] })
        .addTo(group)
    }

    map.fitBounds(polylineLayer.getBounds(), { padding: [32, 32] })
    setTimeout(() => map.invalidateSize(), 100)
  }, [showMap, route, liveMarkerPos, sharingLive])

  // Clean up Leaflet map instance when hidden or unmounted
  useEffect(() => {
    if (!showMap && mapRef.current) {
      mapRef.current.remove()
      mapRef.current = null
      layerGroupRef.current = null
    }
  }, [showMap])

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
        layerGroupRef.current = null
      }
    }
  }, [])

  async function useMyGps() {
    setGpsBusy(true)
    setError('')
    setOriginSuggestions([])
    try {
      const pos = await getCurrentBrowserPosition()
      setOriginPos(pos)
      const rev = await reverseGeocode(pos[0], pos[1])
      setOriginText(rev.neighborhood || rev.title)
    } catch (err) {
      setError(err.message || 'Unable to read GPS.')
    } finally {
      setGpsBusy(false)
    }
  }

  async function handleOriginChange(val) {
    setOriginText(val)
    if (val.trim().length >= 3) {
      try {
        const list = await suggestAddresses(val)
        setOriginSuggestions(list)
      } catch {
        setOriginSuggestions([])
      }
    } else {
      setOriginSuggestions([])
    }
  }

  async function resolveOriginText(event) {
    event.preventDefault()
    if (!originText.trim()) return
    setBusy(true)
    setError('')
    setOriginSuggestions([])
    try {
      const res = await geocodeAddress(originText)
      setOriginPos(res.position)
      setOriginText(res.title)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function resolveDestText(event) {
    event.preventDefault()
    if (!destText.trim()) return
    setBusy(true)
    setError('')
    try {
      const res = await geocodeAddress(destText)
      setDestPos(res.position)
      setDestText(res.title)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const label = donation ? donation.title || formatFoodType(donation.food_type) : ''
  const travelLabel = TRAVEL_MODES.find((m) => m.value === travelMode)?.label || travelMode

  function handleClose() {
    setSharingLive(false)
    closeModal(dialogRef, onClose)
  }

  return (
    <dialog
      ref={dialogRef}
      className="commute-dialog"
      aria-labelledby="commute-dialog-title"
      onCancel={(e) => {
        e.preventDefault()
        handleClose()
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose()
      }}
    >
      <div className="commute-head">
        <div>
          <span className="commute-badge">
            <RouteIcon size={13} /> AWS Location Service · Commute
          </span>
          <h2 id="commute-dialog-title">Pickup route for {label}</h2>
        </div>
        <button type="button" className="identity-close" onClick={handleClose}>
          Close
        </button>
      </div>

      <div className="commute-ends">
        <form className="commute-end-box" onSubmit={resolveOriginText}>
          <div className="commute-end-top">
            <span>1. Your end (origin)</span>
            <button type="button" className="gps-btn" disabled={gpsBusy} onClick={useMyGps}>
              <GpsPinIcon size={14} />
              {gpsBusy ? 'Locating...' : 'Use my GPS'}
            </button>
          </div>
          <div className="commute-input-row">
            <input
              type="text"
              value={originText}
              onChange={(e) => handleOriginChange(e.target.value)}
              placeholder="Click Use my GPS or type starting area (e.g. Andheri West, Mumbai)"
            />
            <button type="submit" className="gps-btn" disabled={busy}>
              Set
            </button>
          </div>
          {originSuggestions.length > 0 && (
            <div className="suggest-list">
              {originSuggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="suggest-item"
                  onClick={() => {
                    setOriginText(s.title)
                    setOriginPos(s.position)
                    setOriginSuggestions([])
                  }}
                >
                  {s.title}
                </button>
              ))}
            </div>
          )}
        </form>

        <form className="commute-end-box" onSubmit={resolveDestText}>
          <div className="commute-end-top">
            <span>2. Donor pickup end (destination)</span>
            <span>{destPos ? `${destPos[1].toFixed(3)}, ${destPos[0].toFixed(3)}` : 'Pending'}</span>
          </div>
          <div className="commute-input-row">
            <input
              type="text"
              value={destText}
              onChange={(e) => setDestText(e.target.value)}
              placeholder="Donor pickup area or city"
            />
            <button type="submit" className="gps-btn" disabled={busy}>
              Locate
            </button>
          </div>
        </form>
      </div>

      <div className="mode-row">
        <div className="mode-pills" role="group" aria-label="Travel mode">
          {TRAVEL_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              className="mode-pill"
              aria-pressed={travelMode === m.value}
              onClick={() => setTravelMode(m.value)}
            >
              {m.label}
            </button>
          ))}
        </div>
        {busy && <span className="muted-label">Calculating AWS route...</span>}
      </div>

      {error && (
        <div className="error-banner" style={{ marginBottom: '12px' }}>
          {error}
        </div>
      )}

      {samePlace || zeroDistance ? (
        <div className="route-same-hint" role="status">
          Origin and destination are the same — enter a different start location to see the route
        </div>
      ) : null}

      {showMap && (
        <div className="route-map-card">
          <div
            ref={mapContainerRef}
            className="commute-map-container"
            style={{ width: '100%', height: '240px', borderRadius: '10px', zIndex: 1 }}
            aria-label={`Route map showing ${route.distanceKm} km commute`}
          />
          <div className="route-stats">
            <div>
              <div className="route-stat-main">
                {route.durationMin} <span>min</span> · {route.distanceKm} km
              </div>
              <div className="route-stat-sub">
                Live AWS Location Service route ({travelLabel})
              </div>
            </div>
            <span className="status-pill is-open">Ready to commute ({sharingLive ? 'Live' : 'Offline'})</span>
          </div>
        </div>
      )}

      {isClaimant ? (
        <div
          className="live-sharing-row"
          style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}
        >
          <button
            type="button"
            className={sharingLive ? 'pill-btn is-coral' : 'pill-btn-outline'}
            onClick={() => {
              if (!navigator.geolocation) {
                setLiveError('Geolocation not supported in this browser.')
                return
              }
              setSharingLive(!sharingLive)
            }}
          >
            <span
              style={{
                display: 'inline-block',
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: sharingLive ? '#2e7d32' : '#888',
                marginRight: 6,
                animation: sharingLive ? 'annsetu-live-pulse 1.8s ease-out infinite' : 'none',
              }}
              aria-hidden="true"
            />
            {sharingLive ? 'Stop sharing live location' : 'Share live location'}
          </button>
          {liveError && <span className="error-banner" style={{ margin: 0 }}>{liveError}</span>}
        </div>
      ) : donation && donation.status === 'OPEN' ? (
        <div className="live-share-hint">Claim this donation to share live location</div>
      ) : donation && donation.status === 'CLAIMED' ? (
        <div className="live-share-hint">
          Live tracking is active for the volunteer who claimed this donation.
        </div>
      ) : null}

      {liveUpdatedAt !== null && typeof liveUpdatedAt === 'number' && (
        <div style={{ marginTop: '8px', fontSize: '11px', color: 'var(--muted)' }}>
          Last updated {liveUpdatedAt}s ago
        </div>
      )}
    </dialog>
  )
}