import { useEffect, useState } from 'react'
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

function buildSvgPath(polyline) {
  if (!polyline || polyline.length < 2) return null
  const lngs = polyline.map((p) => p[0])
  const lats = polyline.map((p) => p[1])
  const minLng = Math.min(...lngs)
  const maxLng = Math.max(...lngs)
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const spanLng = Math.max(0.002, maxLng - minLng)
  const spanLat = Math.max(0.002, maxLat - minLat)

  const pad = 36
  const w = 520
  const h = 190
  const toPoint = ([lng, lat]) => {
    const x = pad + ((lng - minLng) / spanLng) * (w - pad * 2)
    const y = h - pad - ((lat - minLat) / spanLat) * (h - pad * 2)
    return [Number(x.toFixed(1)), Number(y.toFixed(1))]
  }

  const pts = polyline.map(toPoint)
  const d = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x},${y}`).join(' ')
  return { d, start: pts[0], end: pts[pts.length - 1], w, h }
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
          setLiveUpdatedAt(diffSec > 0 ? diffSec : null)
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
    let lastSend = 0
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now()
        if (now - lastSend < 12000) return
        lastSend = now
        const { latitude, longitude } = pos.coords
        updateDonationLocation(donation.donationId, { lat: latitude, lng: longitude })
          .then(() => {
            const updatedDate = new Date()
            setLiveUpdatedAt(0)
            setTimeout(() => {
              const diffSec = Math.round((Date.now() - updatedDate.getTime()) / 1000)
              setLiveUpdatedAt(diffSec > 0 ? diffSec : null)
            }, 1000)
          })
          .catch(() => {
            setLiveError('Could not share live location.')
          })
      },
      (err) => {
        setLiveError('Geolocation unavailable: ' + (err.message || err))
        setSharingLive(false)
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 5000 }
    )
    return () => {
      if (watchId) navigator.geolocation.clearWatch(watchId)
    }
  }, [sharingLive, donation, isClaimant])

  // Inject global live-pulse keyframes if not already present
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
    `
    document.head.appendChild(style)
    return () => {
      if (style.parentNode) style.parentNode.removeChild(style)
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

  const svgData = route ? buildSvgPath(route.polyline) : null
  const samePlace = isSamePosition(originPos, destPos)
  const zeroDistance = Boolean(route) && Number(route.distanceKm) === 0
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

      {!samePlace && !zeroDistance && route && svgData && (
        <div className="route-map-card">
          <svg
            viewBox={`0 0 ${svgData.w} ${svgData.h}`}
            width="100%"
            height="190"
            role="img"
            aria-label={`Route map showing ${route.distanceKm} km commute`}
          >
            <defs>
              <pattern id="annsetu-grid" width="26" height="26" patternUnits="userSpaceOnUse">
                <path className="route-grid-line" d="M 26 0 L 0 0 0 26" fill="none" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width={svgData.w} height={svgData.h} fill="url(#annsetu-grid)" />
            <path
              className="route-line"
              d={svgData.d}
              fill="none"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle className="route-start" cx={svgData.start[0]} cy={svgData.start[1]} r="8" />
            <circle className="route-start-core" cx={svgData.start[0]} cy={svgData.start[1]} r="3.5" />
            <text
              className="route-pin-label"
              x={svgData.start[0]}
              y={svgData.start[1] - 14}
              textAnchor="middle"
            >
              You
            </text>
            <circle className="route-end" cx={svgData.end[0]} cy={svgData.end[1]} r="9" />
            <circle className="route-end-core" cx={svgData.end[0]} cy={svgData.end[1]} r="4" />
            <text
              className="route-pin-label"
              x={svgData.end[0]}
              y={svgData.end[1] - 16}
              textAnchor="middle"
            >
              Pickup
            </text>
            {liveMarkerPos && (
              <circle
                className="route-live-marker"
                cx={liveMarkerPos[0]}
                cy={liveMarkerPos[1]}
                r="8"
                fill={sharingLive ? '#2e7d32' : '#e86c00'}
                stroke="#fff"
                strokeWidth="1.5"
                style={{ animation: sharingLive ? 'annsetu-live-pulse 1.8s ease-out infinite' : 'none' }}
              />
            )}
          </svg>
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
