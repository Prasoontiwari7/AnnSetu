import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import CommuteModal from './CommuteModal.jsx'
import { RefreshIcon, RouteIcon } from './Icons.jsx'
import { CompactUrgency } from './UrgencyBar.jsx'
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
  }, [fetchStatus, reloadTick, session, onDataChange])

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

  return (
    <>
      <div className="toolbar-row">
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
          <div />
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
        <div className="form-alert is-error" role="alert" style={{ marginBottom: 20 }}>
          {error}
        </div>
      )}

      {!session ? (
        <div className="card-surface empty-state">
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
        <div className="card-surface empty-state">Loading donations...</div>
      ) : visibleItems.length === 0 ? (
        <div className="card-surface empty-state">
          <h3>
            {scope === 'assigned'
              ? 'No assigned pickups right now'
              : `No ${filter === 'ALL' ? '' : filter.toLowerCase() + ' '}donations right now`}
          </h3>
          <p>
            {scope === 'assigned'
              ? 'Claim an open donation below to start a pickup.'
              : filter === 'OPEN'
                ? isClaimerRole
                  ? 'All posted surplus has been claimed. Check back soon for new pickups.'
                  : 'All posted surplus has been claimed. Check back soon or post a donation.'
                : 'Switch tabs or refresh to see the latest updates.'}
          </p>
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
                <div className="donation-card-head">
                  <div>
                    <div className="donation-food-type">{formatFoodType(item.food_type)}</div>
                    <h3 className="donation-title">{label}</h3>
                  </div>
                  {renderStatusBadge(item.status)}
                </div>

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
                    <dd>{item.location || '—'}</dd>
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
                  <div className="donation-claimed-by" style={{ fontSize: '0.85rem', marginBottom: 8 }}>
                    <strong>{item.status === 'DELIVERED' ? 'Delivered by:' : 'Claimed by:'}</strong>{' '}
                    {isClaimedByMe ? `You (${claimedByEmail})` : claimedByEmail}
                  </div>
                )}

                <CompactUrgency score={item.urgency_score} />

                <div className="donation-card-actions" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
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

                  {item.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      className="pill-btn-outline"
                      style={{ gap: '5px', padding: '7px 13px' }}
                      onClick={() => openCommute(item)}
                    >
                      <RouteIcon size={14} />
                      Route
                    </button>
                  )}
                </div>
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
