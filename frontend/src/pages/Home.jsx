import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Footer from '../components/Footer.jsx'
import Hero from '../components/Hero.jsx'
import { DonateIcon, NgoIcon, VolunteerIcon } from '../components/Icons.jsx'
import Navbar from '../components/Navbar.jsx'
import Reveal from '../components/Reveal.jsx'
import { CompactUrgency, SegmentedUrgency } from '../components/UrgencyBar.jsx'
import {
  estimateUrgency,
  formatFoodType,
  formatSafeUntil,
  listDonations,
} from '../lib/api.js'
import { getStoredSession, subscribeAuth } from '../lib/auth.js'
import './Home.css'
import './Pages.css'

const FALLBACK_EXAMPLE = {
  title: 'Hot cooked food',
  quantity: 'Portions: 40',
  location: 'Pickup: City Centre',
  food_type: 'hot_cooked',
  hours_since_cooked: 1.5,
  ambient_temp_c: 28,
  urgency_score: 78,
  status: 'CLAIMED',
  volunteer_email: 'Volunteer en route · ETA 25 min',
  isExample: true,
}

const SURPLUS_DEMO = [
  {
    category: 'Hot cooked meal',
    title: 'Dal makhani & jeera rice — Diwali office party surplus',
    quantity: '60 portions',
    location: 'Andheri West, Mumbai',
    food_type: 'hot_cooked',
    hours: 2,
    temp: 28,
    pill: 'is-open',
    statusLabel: 'Open',
    note: 'Posted 12 min ago by Shivaji Caterers',
  },
  {
    category: 'Sweets & dairy',
    title: 'Gulab jamun, rabri & paneer trays — wedding catering leftover',
    quantity: '35 portions',
    location: 'Connaught Place, Delhi',
    food_type: 'sweets_dairy',
    hours: 3,
    temp: 24,
    pill: 'is-claimed',
    statusLabel: 'In progress',
    note: 'Claimed by Sahaara Trust · volunteer en route',
  },
  {
    category: 'Packaged groceries',
    title: 'Sealed atta, rice & canned goods box — festive stock clear-out',
    quantity: '22 kg packaged',
    location: 'Koramangala, Bengaluru',
    food_type: 'packaged_groceries',
    hours: 24,
    temp: 26,
    pill: 'is-open',
    statusLabel: 'Open',
    note: 'Posted 34 min ago by Meera’s Home Kitchen',
  },
]

export default function Home() {
  const [session, setSession] = useState(getStoredSession)
  const [featured, setFeatured] = useState(FALLBACK_EXAMPLE)

  useEffect(() => subscribeAuth(setSession), [])

  useEffect(() => {
    if (!session) return undefined
    let cancelled = false
    listDonations('ALL')
      .then((all) => {
        if (cancelled || !all.length) return
        const openOrClaimed =
          all.find((d) => d.status === 'OPEN') ||
          all.find((d) => d.status === 'CLAIMED') ||
          all[0]
        if (openOrClaimed) setFeatured(openOrClaimed)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [session])

  const cardTitle = featured.title || formatFoodType(featured.food_type)
  const cardMeta = featured.isExample
    ? `${featured.quantity} · ${featured.location}`
    : [
        featured.quantity,
        featured.location,
        `${featured.hours_since_cooked}h cooked · ${featured.ambient_temp_c}°C`,
        featured.safe_until ? `Safe until ${formatSafeUntil(featured.safe_until)}` : '',
      ]
        .filter(Boolean)
        .join(' · ')

  const statusText =
    featured.status === 'OPEN'
      ? 'Ready for NGO claim'
      : featured.status === 'CLAIMED'
        ? featured.isExample
          ? 'Claimed by Sahaara Trust'
          : 'Claimed by volunteer'
        : 'Delivered'

  const statusBadge =
    featured.status === 'OPEN'
      ? 'Open'
      : featured.status === 'CLAIMED'
        ? 'In progress'
        : 'Delivered'

  return (
    <div className="hero-page">
      <Navbar />
      <main>
        <Hero />

        <section className="home-band" aria-labelledby="network-heading">
          <Reveal className="metrics-strip">
            <Reveal as="div" className="metric-item" delay={0}>
              <div className="metric-val">
                &lt; 60<span>s</span>
              </div>
              <div className="metric-label">To post surplus meals with automatic expiry math</div>
            </Reveal>
            <Reveal as="div" className="metric-item" delay={90}>
              <div className="metric-val">
                4h–72<span>h</span>
              </div>
              <div className="metric-label">Dynamic shelf-life windows scored by ambient temp</div>
            </Reveal>
            <Reveal as="div" className="metric-item" delay={180}>
              <div className="metric-val">
                100<span>%</span>
              </div>
              <div className="metric-label">Protected pickup details until a verified claim</div>
            </Reveal>
          </Reveal>

          <div className="network-grid">
            <Reveal>
              <p className="eyebrow">Food rescue network</p>
              <h2 id="network-heading" className="network-title">
                Surplus food, reaching people who need it.
              </h2>
              <p className="network-copy">
                AnnSetu connects restaurants, events and households with verified NGOs and
                volunteers, so edible food gets delivered before it expires.
              </p>
              <div className="network-actions">
                <Link className="btn btn-solid" to="/donate">
                  Donate food <span aria-hidden="true">→</span>
                </Link>
                <Link className="btn btn-outline" to="/donations">
                  Find donations
                </Link>
              </div>
            </Reveal>

            <Reveal delay={120}>
              <div className="live-card">
                <div className="live-card-top">
                  <div className="live-label">
                    <span className="live-dot" aria-hidden="true" />
                    {featured.isExample ? 'Live example' : 'Live from AnnSetu'}
                  </div>
                  <span className="status-chip">{statusBadge}</span>
                </div>
                <h3 className="live-title">{cardTitle}</h3>
                <div className="live-meta">{cardMeta}</div>

                <div className="live-divider" />

                <div className="urgency-label">Urgency</div>
                <SegmentedUrgency score={featured.urgency_score} />
                <div className="urgency-caption">
                  {featured.urgency_score} / 100 ·{' '}
                  {featured.urgency_score >= 70 ? 'claim window closing' : 'safe window active'}
                </div>

                <div className="live-divider" />

                <div className="live-status-row">
                  <div>
                    <div className="live-status-title">{statusText}</div>
                    <div className="live-status-sub">
                      {featured.volunteer_email || 'Volunteer en route · real-time tracking'}
                    </div>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>

          <Reveal as="section" className="surplus-section" aria-labelledby="surplus-heading">
            <div className="section-head">
              <div>
                <p className="eyebrow">
                  <span className="live-dot" aria-hidden="true" />
                  Example listings
                </p>
                <h2 id="surplus-heading" className="section-title">
                  What a listing looks like
                </h2>
              </div>
              <p className="section-sub">
                Illustrative examples only. Live donations appear on the Donations page.
              </p>
            </div>
            <div className="surplus-grid">
              {SURPLUS_DEMO.map((item, index) => {
                const urgency = estimateUrgency(item.food_type, item.hours, item.temp)
                return (
                  <Reveal as="article" className="surplus-card" key={item.title} delay={index * 90}>
                    <div className="surplus-card-top">
                      <span className="surplus-category">{item.category}</span>
                      <span className={`status-pill ${item.pill}`}>{item.statusLabel}</span>
                    </div>
                    <h3 className="surplus-title">{item.title}</h3>
                    <div className="surplus-meta">
                      {[item.quantity, item.location, `${item.hours}h · ${item.temp}°C`].join(' · ')}
                    </div>
                    <div className="surplus-urgency">
                      <CompactUrgency score={urgency} />
                      <span className="surplus-urgency-note">
                        {urgency >= 70 ? 'Claim window closing' : 'Safe window active'}
                      </span>
                    </div>
                    <div className="surplus-note">{item.note}</div>
                  </Reveal>
                )
              })}
            </div>
          </Reveal>

          <Reveal as="section" id="how-it-works" className="roles-section" aria-labelledby="roles-heading">
            <div className="roles-header">
              <h2 id="roles-heading" className="roles-heading">
                Choose how you take part
              </h2>
              <span className="roles-sub">Every handoff is tracked from kitchen to table.</span>
            </div>
            <div className="roles-grid">
              <article className="role-card">
                <div>
                  <div className="role-top">
                    <div className="role-num">01</div>
                    <div className="role-icon-badge">
                      <DonateIcon size={20} />
                    </div>
                  </div>
                  <h3>Donors</h3>
                  <p>
                    Restaurants, caterers, hostels and event hosts can post surplus food in under a
                    minute.
                  </p>
                </div>
                <Link className="role-link" to="/donate">
                  Get started <span aria-hidden="true">→</span>
                </Link>
              </article>

              <article className="role-card">
                <div>
                  <div className="role-top">
                    <div className="role-num">02</div>
                    <div className="role-icon-badge">
                      <NgoIcon size={20} />
                    </div>
                  </div>
                  <h3>NGOs</h3>
                  <p>
                    Claim donations nearby, plan pickups and track every meal until it is delivered.
                  </p>
                </div>
                <Link className="role-link" to="/donations?status=OPEN">
                  Get started <span aria-hidden="true">→</span>
                </Link>
              </article>

              <article className="role-card">
                <div>
                  <div className="role-top">
                    <div className="role-num">03</div>
                    <div className="role-icon-badge">
                      <VolunteerIcon size={20} />
                    </div>
                  </div>
                  <h3>Volunteers</h3>
                  <p>
                    Pick up claimed donations and confirm drop-offs from your phone or laptop.
                  </p>
                </div>
                <Link className="role-link" to="/donations?status=CLAIMED">
                  Get started <span aria-hidden="true">→</span>
                </Link>
              </article>
            </div>
          </Reveal>
        </section>
      </main>
      <Footer />
    </div>
  )
}