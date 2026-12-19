import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import CommuteModal from '../components/CommuteModal.jsx'
import Footer from '../components/Footer.jsx'
import { RefreshIcon, RouteIcon } from '../components/Icons.jsx'
import Navbar from '../components/Navbar.jsx'
import { CompactUrgency } from '../components/UrgencyBar.jsx'
import {
  cancelDonation,
  claimDonation,
  deliverDonation,
  formatFoodType,
  formatSafeUntil,
  listDonations,
} from '../lib/api.js'
import { getStoredSession, openSignInModal, subscribeAuth } from '../lib/auth.js'
import './Pages.css'

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'OPEN', label: 'Open' },
  { value: 'CLAIMED', label: 'Claimed' },
  { value: 'DELIVERED', label: 'Delivered' },
]

function normalizeFilter(param) {
  if (!param) return 'ALL'
  const upper = param.toUpperCase()
  return FILTERS.some((f) => f.value === upper) ? upper : 'OPEN'
}

export default function Donations() {
  const [searchParams, setSearchParams] = useSearchParams()
  const filter = normalizeFilter(searchParams.get('status'))

  const [session, setSession] = useState(getStoredSession)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(Boolean(getStoredSession()))
  const [error, setError] = useState('')
  const [actionBusyId, setActionBusyId] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const photoDialogRef = useRef(null)
  const [previewPhoto, setPreviewPhoto] = useState(null)

  const commuteDialogRef = useRef(null)
  const [commuteTarget, setCommuteTarget] = useState(null)

  useEffect(() => subscribeAuth(setSession), [])

  useEffect(() => {
    if (!session) return undefined
    let cancelled = false
    listDonations(filter)
      .then((list) => {
        if (!cancelled) {
          setItems(list)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || 'Failed to load donations.')
          setItems([])
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [filter, reloadTick, session])

  function setFilter(nextFilter) {
    if (session) setLoading(true)
    setError('')
    setSearchParams({ status: nextFilter })
  }

  function refreshList() {
    if (!session) return
    setLoading(true)
    setReloadTick((t) => t + 1)
  }

  function openPhoto(url, label) {
    setPreviewPhoto({ url, label })
    photoDialogRef.current?.showModal()
  }

  function openCommute(item) {
    setCommuteTarget(item)
    commuteDialogRef.current?.showModal()
  }

  async function handleClaim(item) {
    if (!session) {
      openSignInModal()
      return
    }
    setActionBusyId(item.donationId)
    setError('')
    try {
      await claimDonation(item.donationId)
      setFilter('CLAIMED')
    } catch (err) {
      if (err.status === 401) openSignInModal()
      setError(err.message || 'Could not claim donation.')
    } finally {
      setActionBusyId('')
    }
  }

  async function handleDeliver(item) {
    setActionBusyId(item.donationId)
    setError('')
    try {
      await deliverDonation(item.donationId)
      setFilter('DELIVERED')
    } catch (err) {
      if (err.status === 401) openSignInModal()
      setError(err.message || 'Could not mark donation as delivered.')
    } finally {
      setActionBusyId('')
    }
  }

  async function handleCancel(item) {
    setActionBusyId(item.donationId)
    setError('')
    try {
      await cancelDonation(item.donationId)
      refreshList()
    } catch (err) {
      if (err.status === 401) openSignInModal()
      setError(err.message || 'Could not cancel donation.')
    } finally {
      setActionBusyId('')
    }
  }

  function renderStatusBadge(status) {
    if (status === 'OPEN') return <span className="status-pill is-open">Open</span>
    if (status === 'CLAIMED') return <span className="status-pill is-claimed">Claimed</span>
    if (status === 'CANCELLED') return <span className="status-pill is-cancelled">Cancelled</span>
    if (status === 'EXPIRED') return <span className="status-pill is-cancelled">Expired</span>
    if (status === 'DELIVERED') return <span className="status-pill is-delivered">Delivered</span>
    return <span className="status-pill is-cancelled">{status}</span>
  }

  const currentUserId = session?.user?.sub

  function renderAction(item) {
    const busy = actionBusyId === item.donationId
    const isDonor = currentUserId && item.donor_id === currentUserId
    const isClaimer = currentUserId && item.claimed_by_id === currentUserId

    const commuteBtn = (
      <button
        type="button"
        className="pill-btn-outline"
        style={{ gap: '5px', padding: '7px 13px' }}
        onClick={() => openCommute(item)}
      >
        <RouteIcon size={14} /> Route
      </button>
    )

    if (item.status === 'OPEN') {
      return (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {commuteBtn}
          <button
            type="button"
            className="action-btn"
            disabled={busy}
            onClick={() => handleClaim(item)}
          >
            {busy ? 'Working...' : 'Claim'}
          </button>
          {isDonor && (
            <button
              type="button"
              className="pill-btn-outline"
              disabled={busy}
              onClick={() => handleCancel(item)}
            >
              Cancel
            </button>
          )}
        </div>
      )
    }

    if (item.status === 'CLAIMED') {
      return (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {commuteBtn}
          {isClaimer && (
            <button
              type="button"
              className="action-btn is-coral"
              disabled={busy}
              onClick={() => handleDeliver(item)}
            >
              {busy ? 'Updating...' : 'Mark delivered'}
            </button>
          )}
          {!isClaimer && isDonor && (
            <button
              type="button"
              className="pill-btn-outline"
              disabled={busy}
              onClick={() => handleCancel(item)}
            >
              {busy ? 'Cancelling...' : 'Cancel'}
            </button>
          )}
        </div>
      )
    }

    return <span className="muted-label">Completed</span>
  }

  return (
    <div className="hero-page">
      <Navbar />
      <main className="page-shell">
        <h1 className="page-title">Donations near you</h1>
        <p className="page-sub">
          Claim a donation before its safe window closes, and check AWS commute routes from your
          GPS.
        </p>

        <div className="toolbar-row">
          <div className="filter-row" role="group" aria-label="Filter donations by status">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                className="filter-pill"
                aria-pressed={filter === f.value}
                onClick={() => setFilter(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="toolbar-actions">
            {session && (
              <button
                type="button"
                className="pill-btn-outline"
                style={{ gap: '6px' }}
                disabled={loading}
                onClick={refreshList}
              >
                <RefreshIcon size={14} />
                {loading ? 'Refreshing...' : 'Refresh'}
              </button>
            )}
            <Link className="pill-btn" to="/donate">
              + Post donation
            </Link>
          </div>
        </div>

        {error && (
          <div className="error-banner" style={{ marginBottom: '16px' }}>
            {error}
          </div>
        )}

        {!session ? (
          <div className="card-surface empty-state">
            <p style={{ margin: '0 0 14px', color: 'var(--ink)', fontWeight: 600 }}>
              Sign in with Amazon Cognito to view, route, and claim live donations.
            </p>
            <div className="auth-button-row">
              <button
                type="button"
                className="pill-btn-outline"
                onClick={() => openSignInModal('signin')}
              >
                Sign in
              </button>
              <button
                type="button"
                className="pill-btn"
                onClick={() => openSignInModal('signup')}
              >
                Create account
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="table-card">
              {loading ? (
                <div className="empty-state">Loading {filter.toLowerCase()} donations...</div>
              ) : items.length === 0 ? (
                <div className="empty-state">
                  No {filter === 'ALL' ? '' : `${filter.toLowerCase()} `}donations found right now.
                </div>
              ) : (
                <table className="donations-table">
                  <thead>
                    <tr>
                      <th>Food</th>
                      <th>Details</th>
                      <th>Urgency</th>
                      <th>Safe until</th>
                      <th>Status</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => {
                      const label = item.title || formatFoodType(item.food_type)
                      const details = [
                        item.quantity,
                        item.location,
                        `${item.hours_since_cooked}h cooked · ${item.ambient_temp_c}°C`,
                      ]
                        .filter(Boolean)
                        .join(' · ')

                      return (
                        <tr key={item.donationId}>
                          <td>
                            <div className="food-cell">
                              {item.image_url && (
                                <button
                                  type="button"
                                  className="thumb-btn"
                                  onClick={() => openPhoto(item.image_url, label)}
                                >
                                  <img className="food-thumb" src={item.image_url} alt={label} />
                                </button>
                              )}
                              <div>
                                <div>{label}</div>
                                {(item.exactAddress || item.phone) && (
                                  <div className="muted-label">
                                    {[item.exactAddress, item.phone].filter(Boolean).join(' · ')}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td>{details}</td>
                          <td>
                            <CompactUrgency score={item.urgency_score} />
                          </td>
                          <td>{formatSafeUntil(item.safe_until)}</td>
                          <td>{renderStatusBadge(item.status)}</td>
                          <td>{renderAction(item)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="mobile-cards">
              {loading ? (
                <div className="card-surface empty-state">
                  Loading {filter.toLowerCase()} donations...
                </div>
              ) : items.length === 0 ? (
                <div className="card-surface empty-state">
                  No {filter === 'ALL' ? '' : `${filter.toLowerCase()} `}donations found right now.
                </div>
              ) : (
                items.map((item) => {
                  const label = item.title || formatFoodType(item.food_type)
                  return (
                    <article className="mobile-donation-card" key={item.donationId}>
                      <div className="mobile-card-head">
                        <div className="food-cell">
                          {item.image_url && (
                            <button
                              type="button"
                              className="thumb-btn"
                              onClick={() => openPhoto(item.image_url, label)}
                            >
                              <img className="food-thumb" src={item.image_url} alt={label} />
                            </button>
                          )}
                          <strong>{label}</strong>
                        </div>
                        {renderStatusBadge(item.status)}
                      </div>
                      <div className="mobile-card-meta">
                        <span>
                          {[
                            item.quantity,
                            item.location,
                            `${item.hours_since_cooked}h · ${item.ambient_temp_c}°C`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <span>Safe: {formatSafeUntil(item.safe_until)}</span>
                      </div>
                      {(item.exactAddress || item.phone) && (
                        <div className="muted-label">
                          {[item.exactAddress, item.phone].filter(Boolean).join(' · ')}
                        </div>
                      )}
                      <CompactUrgency score={item.urgency_score} />
                      <div>{renderAction(item)}</div>
                    </article>
                  )
                })
              )}
            </div>
          </>
        )}
      </main>
      <Footer />

      <dialog
        ref={photoDialogRef}
        className="photo-dialog"
        aria-label="Donation photo preview"
        onClick={(e) => {
          if (e.target === photoDialogRef.current) photoDialogRef.current?.close()
        }}
      >
        {previewPhoto && <img src={previewPhoto.url} alt={previewPhoto.label} />}
      </dialog>

      <CommuteModal
        dialogRef={commuteDialogRef}
        donation={commuteTarget}
        onClose={() => setCommuteTarget(null)}
      />
    </div>
  )
}
