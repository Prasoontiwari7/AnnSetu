import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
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
import './Dashboard.css'
import './Pages.css'

const HIGH_URGENCY = 60

const ROLE_META = {
  donor: {
    title: 'Donor dashboard',
    sub: 'Post surplus, track NGO claims, and cancel listings before the safe window closes.',
  },
  restaurant: {
    title: 'Restaurant dashboard',
    sub: 'Post surplus, track NGO claims, and cancel listings before the safe window closes.',
  },
  ngo: {
    title: 'NGO dashboard',
    sub: 'Bulk and high-urgency open donations near you, with claim actions and AWS commute route checks.',
  },
  volunteer: {
    title: 'Volunteer dashboard',
    sub: 'Your assigned pickups with mark-delivered and live AWS commute routes.',
  },
}

function statusBadge(status) {
  if (status === 'OPEN') return <span className="status-pill is-open">Open</span>
  if (status === 'CLAIMED') return <span className="status-pill is-claimed">Claimed</span>
  if (status === 'CANCELLED') return <span className="status-pill is-cancelled">Cancelled</span>
  return <span className="status-pill is-delivered">Delivered</span>
}

function DashItem({ item, badge, urgencyLabel, actions }) {
  const label = item.title || formatFoodType(item.food_type)
  const meta = [
    item.quantity,
    item.location,
    `${item.hours_since_cooked}h · ${item.ambient_temp_c}°C`,
    item.safe_until ? `Safe until ${formatSafeUntil(item.safe_until)}` : '',
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <article className="dash-item">
      <div className="dash-item-head">
        <div className="dash-item-title">
          <strong>{label}</strong>
          {item.status === 'OPEN' && item.urgency_score >= HIGH_URGENCY && (
            <span className="dash-urgent-chip">High urgency</span>
          )}
        </div>
        {badge}
      </div>
      <div className="dash-item-meta">{meta}</div>
      <div className="dash-item-urgency">
        <CompactUrgency score={item.urgency_score} />
        <span className="dash-urgency-label">{urgencyLabel}</span>
      </div>
      <div className="dash-actions">{actions}</div>
    </article>
  )
}

function StatCard({ value, label }) {
  return (
    <div className="stat-card">
      <div className="stat-val">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  )
}

export default function Dashboard() {
  const [session, setSession] = useState(getStoredSession)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(Boolean(getStoredSession()))
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const commuteDialogRef = useRef(null)
  const [commuteTarget, setCommuteTarget] = useState(null)

  useEffect(
    () =>
      subscribeAuth((next) => {
        setSession(next)
        if (next) {
          setLoading(true)
        } else {
          setLoading(false)
          setItems([])
        }
      }),
    []
  )

  useEffect(() => {
    if (!session) return undefined
    let cancelled = false
    listDonations('ALL')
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
  }, [session, reloadTick])

  const role = session?.user?.role || ''
  const meta = ROLE_META[role] || null
  const userId = session?.user?.sub
  const isDonorRole = role === 'donor' || role === 'restaurant'

  const mine = useMemo(
    () => items.filter((item) => item.donor_id === userId),
    [items, userId]
  )
  const myClaims = useMemo(
    () => mine.filter((item) => item.status === 'CLAIMED'),
    [mine]
  )
  const myDelivered = useMemo(
    () => mine.filter((item) => item.status === 'DELIVERED'),
    [mine]
  )

  const openSorted = useMemo(
    () =>
      items
        .filter((item) => item.status === 'OPEN')
        .sort((a, b) => (b.urgency_score || 0) - (a.urgency_score || 0)),
    [items]
  )
  const highUrgencyCount = useMemo(
    () => openSorted.filter((item) => (item.urgency_score || 0) >= HIGH_URGENCY).length,
    [openSorted]
  )
  const inProgressCount = useMemo(
    () => items.filter((item) => item.status === 'CLAIMED').length,
    [items]
  )

  const assignedPickups = useMemo(
    () =>
      items
        .filter((item) => item.status === 'CLAIMED' && item.claimed_by_id === userId)
        .sort((a, b) => (b.urgency_score || 0) - (a.urgency_score || 0)),
    [items, userId]
  )
  const deliveredByMe = useMemo(
    () =>
      items.filter(
        (item) => item.status === 'DELIVERED' && item.claimed_by_id === userId
      ).length,
    [items, userId]
  )

  function refresh() {
    setLoading(true)
    setReloadTick((tick) => tick + 1)
  }

  function openCommute(item) {
    setCommuteTarget(item)
    commuteDialogRef.current?.showModal()
  }

  async function runAction(donationId, action, failureMessage) {
    setBusyId(donationId)
    setError('')
    try {
      await action(donationId)
      refresh()
    } catch (err) {
      if (err.status === 401) openSignInModal()
      setError(err.message || failureMessage)
    } finally {
      setBusyId('')
    }
  }

  const routeButton = (item) => (
    <button
      key="route"
      type="button"
      className="pill-btn-outline"
      style={{ gap: '5px', padding: '7px 13px' }}
      onClick={() => openCommute(item)}
    >
      <RouteIcon size={14} /> Route
    </button>
  )

  function renderDonorList() {
    if (loading) {
      return <div className="card-surface empty-state">Loading your donations...</div>
    }
    if (mine.length === 0) {
      return (
        <div className="card-surface empty-state">
          You haven&apos;t posted any donations yet.
          <div className="empty-state-actions">
            <Link className="pill-btn" to="/donate">
              Post your first donation
            </Link>
          </div>
        </div>
      )
    }
    return (
      <div className="dash-list">
        {mine.map((item) => (
          <DashItem
            key={item.donationId}
            item={item}
            badge={statusBadge(item.status)}
            urgencyLabel={
              item.status === 'OPEN'
                ? 'Awaiting NGO claim'
                : item.status === 'CLAIMED'
                  ? 'Volunteer en route'
                  : item.status === 'CANCELLED'
                    ? 'Listing cancelled'
                    : 'Rescued and delivered'
            }
            actions={
              item.status === 'OPEN' || item.status === 'CLAIMED' ? (
                <button
                  type="button"
                  className="pill-btn-outline"
                  disabled={busyId === item.donationId}
                  onClick={() =>
                    runAction(item.donationId, cancelDonation, 'Could not cancel donation.')
                  }
                >
                  {busyId === item.donationId ? 'Cancelling...' : 'Cancel'}
                </button>
              ) : (
                <span className="muted-label">
                  {item.status === 'DELIVERED' ? 'Completed' : 'Closed'}
                </span>
              )
            }
          />
        ))}
      </div>
    )
  }

  function renderNgoList() {
    if (loading) {
      return <div className="card-surface empty-state">Loading open donations...</div>
    }
    if (openSorted.length === 0) {
      return (
        <div className="card-surface empty-state">
          No open donations right now. Check back soon or refresh the feed.
        </div>
      )
    }
    return (
      <div className="dash-list">
        {openSorted.map((item) => (
          <DashItem
            key={item.donationId}
            item={item}
            badge={statusBadge(item.status)}
            urgencyLabel={
              (item.urgency_score || 0) >= HIGH_URGENCY
                ? 'Claim window closing — prioritize'
                : 'Safe window active'
            }
            actions={
              <>
                {routeButton(item)}
                <button
                  type="button"
                  className="action-btn"
                  disabled={busyId === item.donationId}
                  onClick={() =>
                    runAction(item.donationId, claimDonation, 'Could not claim donation.')
                  }
                >
                  {busyId === item.donationId ? 'Working...' : 'Claim'}
                </button>
              </>
            }
          />
        ))}
      </div>
    )
  }

  function renderVolunteerList() {
    if (loading) {
      return <div className="card-surface empty-state">Loading your pickups...</div>
    }
    if (assignedPickups.length === 0) {
      return (
        <div className="card-surface empty-state">
          No assigned pickups right now. Claim a donation from the open feed to get started.
          <div className="empty-state-actions">
            <Link className="pill-btn-outline" to="/donations?status=OPEN">
              Browse open donations
            </Link>
          </div>
        </div>
      )
    }
    return (
      <div className="dash-list">
        {assignedPickups.map((item) => (
          <DashItem
            key={item.donationId}
            item={item}
            badge={statusBadge(item.status)}
            urgencyLabel="Your pickup — confirm delivery after drop-off"
            actions={
              <>
                {routeButton(item)}
                <button
                  type="button"
                  className="action-btn is-coral"
                  disabled={busyId === item.donationId}
                  onClick={() =>
                    runAction(
                      item.donationId,
                      deliverDonation,
                      'Could not mark donation as delivered.'
                    )
                  }
                >
                  {busyId === item.donationId ? 'Updating...' : 'Mark delivered'}
                </button>
              </>
            }
          />
        ))}
      </div>
    )
  }

  function renderDashboard() {
    if (!session) {
      return (
        <div className="card-surface empty-state">
          <p style={{ margin: '0 0 14px', color: 'var(--ink)', fontWeight: 600 }}>
            Sign in with Amazon Cognito to open your role-based dashboard.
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
      )
    }

    if (!meta) {
      return (
        <div className="card-surface empty-state">
          <p style={{ margin: '0 0 6px', color: 'var(--ink)', fontWeight: 600 }}>
            No role is set on your account yet.
          </p>
          <div className="muted-label">
            Pick a workspace below — the backend still verifies ownership for every action.
          </div>
          <div className="dash-quick-row">
            <Link className="pill-btn" to="/donate">
              I donate food
            </Link>
            <Link className="pill-btn-outline" to="/donations?status=OPEN">
              I claim donations (NGO)
            </Link>
            <Link className="pill-btn-outline" to="/donations?status=CLAIMED">
              I deliver (Volunteer)
            </Link>
          </div>
        </div>
      )
    }

    let stats
    let listTitle
    let list
    if (isDonorRole) {
      stats = (
        <>
          <StatCard value={mine.length} label="Donations posted" />
          <StatCard value={myClaims.length} label="Active claims on your food" />
          <StatCard value={myDelivered.length} label="Successfully delivered" />
        </>
      )
      listTitle = 'My posted donations'
      list = renderDonorList()
    } else if (role === 'ngo') {
      stats = (
        <>
          <StatCard value={openSorted.length} label="Open donations near you" />
          <StatCard value={highUrgencyCount} label={`High urgency (≥ ${HIGH_URGENCY})`} />
          <StatCard value={inProgressCount} label="In progress (claimed)" />
        </>
      )
      listTitle = 'Bulk & high-urgency open donations'
      list = renderNgoList()
    } else {
      stats = (
        <>
          <StatCard value={assignedPickups.length} label="Assigned pickups" />
          <StatCard value={deliveredByMe} label="Delivered by you" />
          <StatCard
            value={inProgressCount}
            label="Pickups in progress network-wide"
          />
        </>
      )
      listTitle = 'Assigned pickups (claimed by you)'
      list = renderVolunteerList()
    }

    return (
      <>
        <div className="dash-stats">{stats}</div>

        <div className="toolbar-row">
          <h2 className="dash-list-title">{listTitle}</h2>
          <div className="toolbar-actions">
            <button
              type="button"
              className="pill-btn-outline"
              style={{ gap: '6px' }}
              disabled={loading}
              onClick={refresh}
            >
              <RefreshIcon size={14} />
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
            {isDonorRole && (
              <Link className="pill-btn" to="/donate">
                + Post donation
              </Link>
            )}
            {role === 'ngo' && (
              <Link className="pill-btn" to="/donations?status=OPEN">
                View all open
              </Link>
            )}
            {role === 'volunteer' && (
              <Link className="pill-btn" to="/donations?status=CLAIMED">
                View claimed feed
              </Link>
            )}
          </div>
        </div>

        {error && (
          <div className="error-banner" style={{ marginBottom: '16px' }}>
            {error}
          </div>
        )}

        {list}
      </>
    )
  }

  return (
    <div className="hero-page">
      <Navbar />
      <main className="page-shell">
        <h1 className="page-title">{meta ? meta.title : 'Your dashboard'}</h1>
        <p className="page-sub">
          {meta
            ? meta.sub
            : 'Personalized views for donors, NGOs and volunteers — ownership is always enforced by the backend.'}
        </p>
        {renderDashboard()}
      </main>
      <Footer />

      <CommuteModal
        dialogRef={commuteDialogRef}
        donation={commuteTarget}
        onClose={() => setCommuteTarget(null)}
      />
    </div>
  )
}