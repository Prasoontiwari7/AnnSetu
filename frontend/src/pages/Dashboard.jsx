import { useState } from 'react'
import { Link } from 'react-router-dom'
import DonationsFeed from '../components/DonationsFeed.jsx'
import Footer from '../components/Footer.jsx'
import Navbar from '../components/Navbar.jsx'
import { getStoredSession, openSignInModal, subscribeAuth } from '../lib/auth.js'
import { useEffect } from 'react'
import './Dashboard.css'
import './Pages.css'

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
    sub: 'Your assigned pickups and open donations near you, with claim actions and AWS commute route checks.',
  },
  volunteer: {
    title: 'Volunteer dashboard',
    sub: 'Your assigned pickups and open donations ready for delivery.',
  },
}

export default function Dashboard() {
  const [session, setSession] = useState(getStoredSession)

  useEffect(() => subscribeAuth(setSession), [])

  const role = session?.user?.role || 'donor'
  const meta = ROLE_META[role] || ROLE_META.donor
  const isDonorRole = role === 'donor' || role === 'restaurant'
  const isNgoOrVolunteer = role === 'ngo' || role === 'volunteer'

  return (
    <>
      <Navbar />
      <main className="page-main">
        <div className="container">
          <div className="page-header">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <h1>{meta.title}</h1>
                <p className="page-sub">{meta.sub}</p>
              </div>
              {session && isDonorRole && (
                <Link to="/donate" className="btn-primary">
                  + Post donation
                </Link>
              )}
            </div>
          </div>

          {!session ? (
            <div className="empty-state">
              <h3>Sign in to open your dashboard</h3>
              <p>
                Your dashboard shows role-specific donations, assigned pickups, and delivery
                history.
              </p>
              <button type="button" className="btn-primary" onClick={() => openSignInModal()}>
                Sign in
              </button>
            </div>
          ) : isNgoOrVolunteer ? (
            <div style={{ display: 'grid', gap: 36 }}>
              <section>
                <h2 style={{ marginBottom: 12 }}>Assigned pickups</h2>
                <DonationsFeed embedded scope="assigned" hidePostButton />
              </section>
              <section>
                <h2 style={{ marginBottom: 12 }}>
                  {role === 'ngo' ? 'NGO donations feed' : 'Volunteer pickups feed'}
                </h2>
                <DonationsFeed embedded defaultStatus="OPEN" hidePostButton />
              </section>
            </div>
          ) : (
            <section>
              <h2 style={{ marginBottom: 12 }}>Your posted donations</h2>
              <DonationsFeed embedded scope="donor" defaultStatus="ALL" />
            </section>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
