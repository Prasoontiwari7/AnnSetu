import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import CommuteModal from './CommuteModal.jsx'
import { InboxIcon, RefreshIcon, RouteIcon } from './Icons.jsx'
import { UrgencyMeter } from './UrgencyBar.jsx'
import {
  cancelDonation,
  claimDonation,
  deliverDonation,
  formatFoodType,
  formatSafeUntil,
  listDonations,
  releaseDonation,
} from '../lib/api.js'
import { getStoredSession, openSignInModal, subscribeAuth } from '../lib/auth.js'
import { formatAreaLabel } from '../lib/location.js'
import './DonationsFeed.css'

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'OPEN', label: 'Open' },
  { value: 'CLAIMED', label: 'Claimed' },
  { value: 'DELIVERED', label: 'Delivered' },
]

function normalizeFilter(param, fallback = 'ALL') {
  if (!param) return fallback
  const upper = param.toUpperCase()
  return FILTERS.some((f) => f.value === upper) ? upper : fallback
}

function toMs(iso) {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isNaN(t) ? null : t
}

function compareAscNullable(a, b) {
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a - b
}

function compareDescNullable(a, b) {
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1
  return b - a
}

function sortOpen(a, b) {
  const urgDiff = (Number(b.urgency_score) || 0) - (Number(a.urgency_score) || 0)
  if (urgDiff !== 0) return urgDiff
  return compareAscNullable(
    toMs(a.safe_until || a.safeUntil),
    toMs(b.safe_until || b.safeUntil)
  )
}

function sortClaimed(a, b, currentUserId) {
  const aMine = currentUserId && a.claimed_by_id === currentUserId ? 1 : 0
  const bMine = currentUserId && b.claimed_by_id === currentUserId ? 1 : 0
  if (bMine !== aMine) return bMine - aMine

  const claimedDiff = compareDescNullable(
    toMs(a.claimed_at || a.claimedAt || a.updatedAt),
    toMs(b.claimed_at || b.claimedAt || b.updatedAt)
  )
  if (claimedDiff !== 0) return claimedDiff

  return compareAscNullable(
    toMs(a.safe_until || a.safeUntil),
    toMs(b.safe_until || b.safeUntil)
  )
}

function sortDelivered(a, b) {
  return compareDescNullable(
    toMs(a.delivered_at || a.deliveredAt || a.updatedAt || a.created_at || a.createdAt),
    toMs(b.delivered_at || b.deliveredAt || b.updatedAt || b.created_at || b.createdAt)
  )
}

const STATUS_GROUP_ORDER = { OPEN: 0, CLAIMED: 1, DELIVERED: 2 }

function sortDonations(list, activeFilter, currentUserId) {
  const copy = [...list]
  if (activeFilter === 'OPEN') return copy.sort(sortOpen)
  if (activeFilter === 'CLAIMED') return copy.sort((a, b) => sortClaimed(a, b, currentUserId))
  if (activeFilter === 'DELIVERED') return copy.sort(sortDelivered)

  return copy.sort((a, b) => {
    const ga = STATUS_GROUP_ORDER[a.status] ?? 3
    const gb = STATUS_GROUP_ORDER[b.status] ?? 3
    if (ga !== gb) return ga - gb
    if (a.status === 'OPEN') return sortOpen(a, b)
    if (a.status === 'CLAIMED') return sortClaimed(a, b, currentUserId)
    if (a.status === 'DELIVERED') return sortDelivered(a, b)
    return 0
  })
}

export default function DonationsFeed({
  embedded = false,
  defaultStatus = 'ALL',
  hidePostButton = false,
  scope = 'all',
  onDataChange,
  refreshToken = 0,
}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const [localFilter, setLocalFilter] = useState(defaultStatus)
  const filter = embedded
    ? localFilter
    : normalizeFilter(searchParams.get('status'), defaultStatus)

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
    if (session) setLoading(true)
  }, [refreshToken, session])

  const fetchStatus = scope === 'assigned' ? 'CLAIMED' : filter

  useEffect(() => {
    if (!session) return undefined
    let cancelled = false
    listDonations(fetchStatus)
      .then((list) => {
        if (!cancelled) {
          setItems(list)
          setError('')
          if (onDataChange) onDataChange(list)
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
  }, [fetchStatus, reloadTick, session, onDataChange, refreshToken])

  function setFilter(nextFilter) {
    if (session) setLoading(true)
    setError('')
    if (embedded) {
      setLocalFilter(nextFilter)
    } else {
      setSearchParams({ status: nextFilter })
    }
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
      refreshList()
    } catch (err) {
      if (err.status === 401) openSignInModal()
      setError(err.message || 'Could not claim donation.')
      refreshList()
    } finally {
      setActionBusyId('')
    }
  }

  async function handleDeliver(item) {
    setActionBusyId(item.donationId)
    setError('')
    try {
      await deliverDonation(item.donationId)
      refreshList()
    } catch (err) {
      if (err.status === 401) openSignInModal()
      setError(err.message || 'Could not mark donation as delivered.')
    } finally {
      setActionBusyId('')
    }
  }

  async function handleRelease(item) {
    if (!window.confirm('Release this donation back to the open pool?')) {
      return
    }
    setActionBusyId(item.donationId)
    setError('')
    try {
      await releaseDonation(item.donationId)
      refreshList()
    } catch (err) {
      if (err.status === 401) openSignInModal()
      setError(err.message || 'Could not release donation.')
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
  const role = session?.user?.role || 'donor'
  const isClaimerRole = role === 'ngo' || role === 'volunteer'
  const showPostButton = !hidePostButton && !isClaimerRole

  const visibleItems = useMemo(() => {
    let filtered = items
    if (scope === 'donor') {
      filtered = items.filter((item) => item.donor_id === currentUserId)
    } else if (scope === 'assigned') {
      filtered = items.filter(
        (item) => item.status === 'CLAIMED' && item.claimed_by_id === currentUserId
      )
    }
    return sortDonations(
      filtered,
      scope === 'assigned' ? 'CLAIMED' : filter,
      currentUserId
    )
  }, [items, scope, currentUserId, filter])

  function emptyStateContent() {
    if (scope === 'assigned') {
      return {
        title: 'No assigned pickups right now',
        message: 'Claim an open donation from the feed below to start a pickup.',
      }
    }
    if (filter === 'OPEN') {
      return isClaimerRole
        ? {
            title: 'Nothing open right now',
            message: 'All posted surplus has been claimed. Check back soon for new pickups.',
          }
        : {
            title: 'Nothing open right now',
            message: 'All posted surplus has been claimed. Check back soon, or post a donation.',
          }
    }
    if (filter === 'CLAIMED') {
      return {
        title: 'No claimed listings yet',
        message: isClaimerRole
          ? 'Donations you claim will appear here with pickup actions.'
          : 'Listings claimed by an NGO or volunteer will appear here.',
      }
    }
    if (filter === 'DELIVERED') {
      return {
        title: 'No delivered donations yet',
        message: 'Completed handoffs will show up here once volunteers confirm delivery.',
      }
    }
    return {
      title: 'No donations right now',
      message: 'New listings appear here as soon as they are posted on AnnSetu.',
    }
  }

  return (
    <>
      <div className="feed-toolbar">
        {scope !== 'assigned' ? (
          <div className="filter-row" role="group" aria-label="Filter donations by status">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={filter === f.value}
                className="filter-pill"
                onClick={() => setFilter(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="feed-toolbar-note">Pickups assigned to you</span>
        )}

        <div className="toolbar-actions">
          <button
            type="button"
            className="pill-btn-outline"
            onClick={refreshList}
            disabled={loading || !session}
          >
            <RefreshIcon size={14} />
            Refresh
          </button>
          {showPostButton && (
            <Link to="/donate" className="pill-btn">
              + Post donation
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="form-alert is-error" role="alert">
          {error}
        </div>
      )}

      {!session ? (
        <div className="card-surface empty-state">
          <div className="empty-state-icon" aria-hidden="true">
            <InboxIcon size={22} />
          </div>
          <h3>Sign in to view donations</h3>
          <p>
            Listings are visible to signed-in donors, NGOs, and volunteers on the AnnSetu
            network.
          </p>
          <div className="empty-state-actions">
            <button type="button" className="pill-btn" onClick={() => openSignInModal()}>
              Sign in
            </button>
          </div>
        </div>
      ) : loading ? (
        <div className="card-surface empty-state" role="status">
          <div className="empty-state-icon" aria-hidden="true">
            <InboxIcon size={22} />
          </div>
          <h3>Loading donations…</h3>
          <p>Fetching the latest listings from AnnSetu.</p>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="card-surface empty-state">
          <div className="empty-state-icon" aria-hidden="true">
            <InboxIcon size={22} />
          </div>
          <h3>{emptyStateContent().title}</h3>
          <p>{emptyStateContent().message}</p>
          {showPostButton && (
            <div className="empty-state-actions">
              <Link to="/donate" className="pill-btn">
                Post a donation
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="donations-grid">
          {visibleItems.map((item) => {
            const label = item.title || formatFoodType(item.food_type)
            const busy = actionBusyId === item.donationId
            const isDonor = currentUserId && item.donor_id === currentUserId
            const isClaimedByMe = currentUserId && item.claimed_by_id === currentUserId
            const claimedByEmail = item.claimed_by || item.volunteer_email

            return (
              <article key={item.donationId} className="donation-card">
                <header className="donation-card-head">
                  <div className="donation-card-id">
                    <span className="donation-food-type">
                      {formatFoodType(item.food_type)}
                    </span>
                    <h3 className="donation-title">{label}</h3>
                  </div>
                  {renderStatusBadge(item.status)}
                </header>

                {item.image_url && (
                  <button
                    type="button"
                    className="donation-thumb"
                    onClick={() => openPhoto(item.image_url, label)}
                    aria-label={`View photo of ${label}`}
                  >
                    <img src={item.image_url} alt={label} loading="lazy" />
                  </button>
                )}

                <dl className="donation-meta">
                  <div>
                    <dt>Quantity</dt>
                    <dd>{item.quantity || '—'}</dd>
                  </div>
                  <div>
                    <dt>Area</dt>
                    <dd>{formatAreaLabel(item.location)}</dd>
                  </div>
                  <div>
                    <dt>Cooked</dt>
                    <dd>
                      {item.hours_since_cooked}h ago · {item.ambient_temp_c}°C
                    </dd>
                  </div>
                  <div>
                    <dt>Safe until</dt>
                    <dd>{formatSafeUntil(item.safe_until)}</dd>
                  </div>
                </dl>

                {item.status !== 'OPEN' && claimedByEmail && (
                  <div
                    className={`donation-callout${item.status === 'DELIVERED' ? ' is-delivered' : ''}`}
                  >
                    <span className="callout-dot" aria-hidden="true" />
                    <span>
                      <strong>
                        {item.status === 'DELIVERED' ? 'Delivered by' : 'Claimed by'}:
                      </strong>{' '}
                      {isClaimedByMe ? `You (${claimedByEmail})` : claimedByEmail}
                    </span>
                  </div>
                )}

                <UrgencyMeter score={item.urgency_score} />

                <footer className="donation-card-actions">
                  <div className="donation-actions-primary">
                    {item.status === 'OPEN' && isClaimerRole && (
                      <button
                        type="button"
                        className="action-btn"
                        disabled={busy}
                        onClick={() => handleClaim(item)}
                      >
                        {busy ? 'Claiming…' : 'Claim'}
                      </button>
                    )}

                    {item.status === 'CLAIMED' && isClaimedByMe && (
                      <>
                        <button
                          type="button"
                          className="action-btn is-coral"
                          disabled={busy}
                          onClick={() => handleDeliver(item)}
                        >
                          {busy ? 'Updating…' : 'Mark delivered'}
                        </button>
                        <button
                          type="button"
                          className="pill-btn-outline"
                          disabled={busy}
                          onClick={() => handleRelease(item)}
                        >
                          {busy ? 'Releasing…' : 'Release to pool'}
                        </button>
                      </>
                    )}

                    {item.status === 'CLAIMED' && !isClaimedByMe && (
                      <span className="status-pill is-claimed">Locked · Already claimed</span>
                    )}
                  </div>

                  <div className="donation-actions-secondary">
                    {item.status === 'OPEN' && isDonor && (
                      <button
                        type="button"
                        className="pill-btn-outline"
                        disabled={busy}
                        onClick={() => handleCancel(item)}
                      >
                        {busy ? 'Cancelling…' : 'Cancel'}
                      </button>
                    )}

                    {item.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        className="pill-btn-outline"
                        onClick={() => openCommute(item)}
                      >
                        <RouteIcon size={14} />
                        Route
                      </button>
                    )}
                  </div>
                </footer>
              </article>
            )
          })}
        </div>
      )}

      <dialog ref={photoDialogRef} className="photo-dialog" aria-label="Donation photo">
        {previewPhoto && (
          <div className="photo-dialog-inner">
            <img src={previewPhoto.url} alt={previewPhoto.label} />
            <div className="photo-dialog-bar">
              <span>{previewPhoto.label}</span>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => photoDialogRef.current?.close()}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </dialog>

      <CommuteModal
        dialogRef={commuteDialogRef}
        donation={commuteTarget}
        onClose={() => setCommuteTarget(null)}
      />
    </>
  )
}
