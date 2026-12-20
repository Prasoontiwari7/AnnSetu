import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import DonationsFeed from '../components/DonationsFeed.jsx'
import Footer from '../components/Footer.jsx'
import Navbar from '../components/Navbar.jsx'
import { RefreshIcon } from '../components/Icons.jsx'
import { listDonations } from '../lib/api.js'
import { getStoredSession, openSignInModal, subscribeAuth } from '../lib/auth.js'
import './Dashboard.css'
import './Pages.css'

const ROLE_META = {
  donor: {
    eyebrow: 'Donor Studio',
    title: 'Your donations',
    sub: 'Post surplus, track NGO claims, and cancel listings before the safe window closes.',
  },
  restaurant: {
    eyebrow: 'Donor Studio',
    title: 'Your donations',
    sub: 'Post surplus, track NGO claims, and cancel listings before the safe window closes.',
  },
  ngo: {
    eyebrow: 'NGO Dispatch',
    title: 'Assigned & open pickups',
    sub: 'Your assigned pickups and open donations near you, with claim actions and AWS commute route checks.',
  },
  volunteer: {
    eyebrow: 'Volunteer Hub',
    title: 'Assigned & open pickups',
    sub: 'Your assigned pickups and open donations ready for delivery.',
  },
}

function portionsFrom(list) {
  return list.reduce((sum, item) => {
    const match = String(item.quantity || '').match(/(\d+(?:\.\d+)?)/)
    return sum + (match ? Number(match[1]) : 0)
  }, 0)
}

function countByStatus(list, status) {
  return list.filter((item) => item.status === status).length
}

export default function Dashboard() {
  const [session, setSession] = useState(getStoredSession)
  const [stats, setStats] = useState(null)
  const [statsTick, setStatsTick] = useState(0)
  const [feedTick, setFeedTick] = useState(0)
  const lastStatsFetchAt = useRef(0)

  const bumpStats = useCallback(() => {
    const now = Date.now()
    if (now - lastStatsFetchAt.current < 1500) return
    lastStatsFetchAt.current = now
    setStatsTick((tick) => tick + 1)
  }, [])

  useEffect(() => subscribeAuth(setSession), [])

  const role = session?.user?.role || 'donor'
  const meta = ROLE_META[role] || ROLE_META.donor
  const isDonorRole = role === 'donor' || role === 'restaurant'
  const isNgoOrVolunteer = role === 'ngo' || role === 'volunteer'

  useEffect(() => {
    if (!session) return undefined
    let cancelled = false
    const userId = session.user?.sub

    async function loadStats() {
      lastStatsFetchAt.current = Date.now()
      try {
        if (isDonorRole) {
          const all = await listDonations('ALL')
          if (cancelled) return
          const mine = all.filter((item) => item.donor_id === userId)
          setStats([
            { value: countByStatus(mine, 'OPEN'), label: 'Open listings' },
            { value: countByStatus(mine, 'CLAIMED'), label: 'Claimed by NGOs' },
            { value: countByStatus(mine, 'DELIVERED'), label: 'Delivered' },
            { value: portionsFrom(mine), label: 'Total portions' },
          ])
        } else {
          const [claimed, open, delivered] = await Promise.all([
            listDonations('CLAIMED'),
            listDonations('OPEN'),
            listDonations('DELIVERED'),
          ])
          if (cancelled) return
          const mineClaimed = claimed.filter((item) => item.claimed_by_id === userId)
          setStats([
            { value: mineClaimed.length, label: 'Assigned pickups' },
            { value: open.length, label: 'Open near you' },
            { value: delivered.length, label: 'Delivered' },
            {
              value: portionsFrom([...claimed, ...delivered]),
              label: 'Portions rescued',
            },
          ])
        }
      } catch {
        if (!cancelled) setStats(null)
      }
    }

    loadStats()
    return () => {
      cancelled = true
    }
  }, [session, statsTick, isDonorRole])

  return (
    <div className="hero-page">
      <Navbar />
      <main className="page-shell">
        <header className="dash-hero">
          <div className="dash-hero-copy">
            <span className="dash-eyebrow">{meta.eyebrow}</span>
            <h1 className="dash-title">{meta.title}</h1>
            <p className="dash-sub">{meta.sub}</p>
          </div>
          <div className="dash-hero-actions">
            {session && isDonorRole ? (
              <Link to="/donate" className="pill-btn">
                + Post donation
              </Link>
            ) : session ? (
              <button
                type="button"
                className="pill-btn"
                onClick={() => setFeedTick((tick) => tick + 1)}
              >
                <RefreshIcon size={14} />
                Refresh
              </button>
            ) : (
              <button type="button" className="pill-btn" onClick={() => openSignInModal()}>
                Sign in
              </button>
            )}
          </div>
        </header>

        {!session ? (
          <div className="card-surface empty-state">
            <h3>Sign in to open your dashboard</h3>
            <p>
              Your dashboard shows role-specific donations, assigned pickups, and delivery
              history.
            </p>
            <div className="empty-state-actions">
              <button type="button" className="pill-btn" onClick={() => openSignInModal()}>
                Sign in
              </button>
            </div>
          </div>
        ) : (
          <>
            {stats && (
              <div className="dash-stats" role="list" aria-label="Dashboard statistics">
                {stats.map((stat) => (
                  <div className="stat-card" role="listitem" key={stat.label}>
                    <div className="stat-val">{stat.value}</div>
                    <div className="stat-label">{stat.label}</div>
                  </div>
                ))}
              </div>
            )}

            {isNgoOrVolunteer ? (
              <div className="dash-sections">
                <section className="dash-section" aria-labelledby="dash-assigned-heading">
                  <div className="dash-section-head">
                    <h2 className="dash-section-title" id="dash-assigned-heading">
                      Assigned pickups
                    </h2>
                    <span className="dash-section-hint">Claimed and ready for you</span>
                  </div>
                  <DonationsFeed
                    embedded
                    scope="assigned"
                    hidePostButton
                    refreshToken={feedTick}
                    onDataChange={bumpStats}
                  />
                </section>
                <section className="dash-section" aria-labelledby="dash-feed-heading">
                  <div className="dash-section-head">
                    <h2 className="dash-section-title" id="dash-feed-heading">
                      {role === 'ngo' ? 'Open donations near you' : 'Open pickups near you'}
                    </h2>
                    <span className="dash-section-hint">Fresh surplus, urgency-scored</span>
                  </div>
                  <DonationsFeed
                    embedded
                    defaultStatus="OPEN"
                    hidePostButton
                    refreshToken={feedTick}
                    onDataChange={bumpStats}
                  />
                </section>
              </div>
            ) : (
              <section className="dash-section" aria-labelledby="dash-donations-heading">
                <div className="dash-section-head">
                  <h2 className="dash-section-title" id="dash-donations-heading">
                    Your posted donations
                  </h2>
                  <span className="dash-section-hint">Track claims and cancellations</span>
                </div>
                <DonationsFeed
                  embedded
                  scope="donor"
                  defaultStatus="ALL"
                  hidePostButton
                  refreshToken={feedTick}
                  onDataChange={bumpStats}
                />
              </section>
            )}
          </>
        )}
      </main>
      <Footer />
    </div>
  )
}
