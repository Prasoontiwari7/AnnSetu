import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Footer from '../components/Footer.jsx'
import { CameraIcon, GpsPinIcon, SparkIcon } from '../components/Icons.jsx'
import Navbar from '../components/Navbar.jsx'
import { SegmentedUrgency } from '../components/UrgencyBar.jsx'
import {
  FOOD_TYPE_OPTIONS,
  askChefBot,
  createDonation,
  estimateUrgency,
  formatFoodType,
  formatSafeUntil,
  uploadDonationPhoto,
} from '../lib/api.js'
import { getStoredSession, openSignInModal, subscribeAuth } from '../lib/auth.js'
import {
  formatCoordsTag,
  getCurrentBrowserPosition,
  reverseGeocode,
  suggestAddresses,
} from '../lib/location.js'
import './Pages.css'

const CHEFBOT_PRESETS = [
  'Packing hot dal & rice safely',
  'Transporting festive sweets',
  'Preventing buffet food waste',
]

const BOT_TONES = [
  { value: 'quick', label: 'Quick tip' },
  { value: 'detailed', label: 'Detailed checklist' },
]

export default function Donate() {
  const [session, setSession] = useState(getStoredSession)

  const [title, setTitle] = useState('')
  const [foodType, setFoodType] = useState('hot_cooked')
  const [quantity, setQuantity] = useState('')
  const [location, setLocation] = useState('')
  const [locationSuggestions, setLocationSuggestions] = useState([])
  const [gpsBusy, setGpsBusy] = useState(false)
  const [gpsError, setGpsError] = useState('')
  const [phone, setPhone] = useState('')
  const [exactAddress, setExactAddress] = useState('')
  const [hoursSinceCooked, setHoursSinceCooked] = useState('1')
  const [ambientTempC, setAmbientTempC] = useState('26')
  const [photoFile, setPhotoFile] = useState(null)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState(null)

  const [question, setQuestion] = useState('')
  const [botLoading, setBotLoading] = useState(false)
  const [botTips, setBotTips] = useState(null)
  const [botError, setBotError] = useState('')

  const [botFoodType, setBotFoodType] = useState('hot_cooked')
  const [botPortions, setBotPortions] = useState('40')
  const [botTemp, setBotTemp] = useState('26')
  const [botTone, setBotTone] = useState('quick')

  useEffect(() => subscribeAuth(setSession), [])

  const previewUrgency = estimateUrgency(foodType, hoursSinceCooked, ambientTempC)

  async function handleUseGps() {
    setGpsBusy(true)
    setGpsError('')
    setLocationSuggestions([])
    try {
      const [lng, lat] = await getCurrentBrowserPosition()
      const resolved = await reverseGeocode(lng, lat)
      const tag = formatCoordsTag(lng, lat)
      const area =
        resolved.neighborhood && resolved.neighborhood !== tag ? `${resolved.neighborhood} ` : ''
      setLocation(`${area}${tag}`.slice(0, 200))
      setExactAddress(
        resolved.address && resolved.address !== tag ? resolved.address.slice(0, 300) : ''
      )
    } catch (err) {
      setGpsError(err.message || 'Could not detect GPS location.')
    } finally {
      setGpsBusy(false)
    }
  }

  async function handleLocationInput(value) {
    setLocation(value)
    setGpsError('')
    if (value.trim().length >= 3) {
      try {
        const list = await suggestAddresses(value)
        setLocationSuggestions(list)
      } catch {
        setLocationSuggestions([])
      }
    } else {
      setLocationSuggestions([])
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!session) {
      openSignInModal()
      return
    }

    setSubmitting(true)
    setError('')
    setCreated(null)

    try {
      let imageKey
      if (photoFile) {
        imageKey = await uploadDonationPhoto(photoFile)
      }

      const payload = {
        food_type: foodType,
        hours_since_cooked: Number(hoursSinceCooked),
        ambient_temp_c: Number(ambientTempC),
      }
      if (title.trim()) payload.title = title.trim()
      if (quantity.trim()) payload.quantity = quantity.trim()
      if (location.trim()) payload.location = location.trim()
      if (phone.trim()) payload.phone = phone.trim()
      if (exactAddress.trim()) payload.exactAddress = exactAddress.trim()
      if (imageKey) payload.imageKey = imageKey

      const result = await createDonation(payload)
      setCreated(result)
      setTitle('')
      setQuantity('')
      setLocation('')
      setPhone('')
      setExactAddress('')
      setPhotoFile(null)
    } catch (err) {
      if (err.status === 401) {
        openSignInModal()
      }
      setError(err.message || 'Failed to post donation.')
    } finally {
      setSubmitting(false)
    }
  }

  async function runChefBot(promptText) {
    if (!session) {
      openSignInModal()
      return
    }
    setBotLoading(true)
    setBotError('')
    try {
      const context = {
        food_type: botFoodType,
        tone: botTone,
      }
      const portions = Number(botPortions)
      if (portions > 0) context.portions = portions
      const temp = Number(botTemp)
      if (!Number.isNaN(temp)) context.ambient_temp_c = temp

      const tips = await askChefBot(
        promptText || `Safety and zero waste tip for ${formatFoodType(botFoodType).toLowerCase()}`,
        context
      )
      setBotTips(tips)
    } catch (err) {
      if (err.status === 401) openSignInModal()
      setBotError('ChefBot is unavailable right now. Please try again in a moment.')
    } finally {
      setBotLoading(false)
    }
  }

  function handleAskChefBot(event) {
    event.preventDefault()
    runChefBot(question.trim())
  }

  return (
    <div className="hero-page">
      <Navbar />
      <main className="page-shell" style={{ paddingTop: '72px' }}>
        <h1 className="page-title">Donate surplus food</h1>
        <p className="page-sub">
          Post edible surplus food in under a minute. Urgency, safe expiry, and pickup GPS are
          computed via AWS.
        </p>

        {!session && (
          <div className="card-surface" style={{ marginBottom: '24px' }}>
            <div className="toolbar-row" style={{ marginBottom: 0 }}>
              <div>
                <strong>Sign in required to post donations</strong>
                <div className="muted-label">
                  Sign in with your Amazon Cognito account to publish surplus meals.
                </div>
              </div>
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
          </div>
        )}

        <div className="donate-layout">
          <form className="card-surface form-grid" onSubmit={handleSubmit}>
            <div className="form-field">
              <span className="field-label">Food category</span>
              <div className="category-grid" role="group" aria-label="Food category">
                {FOOD_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="category-btn"
                    aria-pressed={foodType === opt.value}
                    onClick={() => setFoodType(opt.value)}
                  >
                    <span className="category-name">{opt.label}</span>
                    <span className="category-shelf">{opt.shelfHours}h safe window</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label htmlFor="food-title">Dish / item title</label>
                <input
                  id="food-title"
                  type="text"
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Hot cooked dal & rice"
                />
              </div>

              <div className="form-field">
                <label htmlFor="food-quantity">Portions / quantity</label>
                <input
                  id="food-quantity"
                  type="text"
                  maxLength={50}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="e.g. 40 portions"
                />
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label htmlFor="hours-cooked">Hours since cooked</label>
                <input
                  id="hours-cooked"
                  type="number"
                  min="0"
                  max="72"
                  step="0.5"
                  required
                  value={hoursSinceCooked}
                  onChange={(e) => setHoursSinceCooked(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label htmlFor="ambient-temp">Ambient temperature (°C)</label>
                <input
                  id="ambient-temp"
                  type="number"
                  min="-10"
                  max="60"
                  step="1"
                  required
                  value={ambientTempC}
                  onChange={(e) => setAmbientTempC(e.target.value)}
                />
              </div>
            </div>

            <div className="form-field">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <label htmlFor="food-location">Pickup area / AWS GPS pin</label>
                <button
                  type="button"
                  className="gps-inline-btn"
                  disabled={gpsBusy}
                  onClick={handleUseGps}
                >
                  <GpsPinIcon size={14} />
                  {gpsBusy ? 'Detecting GPS...' : 'Use my GPS'}
                </button>
              </div>
              <input
                id="food-location"
                type="text"
                maxLength={200}
                value={location}
                onChange={(e) => handleLocationInput(e.target.value)}
                placeholder="Click Use my GPS or search area (e.g. Kurla West, Mumbai)"
              />
              {locationSuggestions.length > 0 && (
                <div className="suggest-list">
                  {locationSuggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="suggest-item"
                      onClick={() => {
                        const tag = formatCoordsTag(s.position[0], s.position[1])
                        setLocation(`${s.title} ${tag}`.slice(0, 200))
                        if (!exactAddress) setExactAddress(s.title.slice(0, 300))
                        setLocationSuggestions([])
                      }}
                    >
                      {s.title}
                    </button>
                  ))}
                </div>
              )}
              {gpsError && (
                <span className="form-hint" style={{ color: 'var(--danger-fg)' }}>
                  {gpsError}
                </span>
              )}
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label htmlFor="donor-phone">Contact phone (private until claimed)</label>
                <input
                  id="donor-phone"
                  type="tel"
                  maxLength={20}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. +91 98765 43210"
                />
              </div>

              <div className="form-field">
                <label htmlFor="exact-address">Exact pickup address (private until claimed)</label>
                <input
                  id="exact-address"
                  type="text"
                  maxLength={300}
                  value={exactAddress}
                  onChange={(e) => setExactAddress(e.target.value)}
                  placeholder="Gate / floor / landmark details"
                />
              </div>
            </div>

            <div className="form-field">
              <span className="field-label">Food photo (optional)</span>
              <div className="upload-zone">
                <input
                  id="food-photo"
                  type="file"
                  accept="image/*"
                  aria-label="Upload food photo"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                />
                <span className="upload-text" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <CameraIcon size={16} />
                  {photoFile ? photoFile.name : 'Choose a photo to upload directly to Amazon S3'}
                </span>
                {photoFile && (
                  <button
                    type="button"
                    className="upload-clear"
                    onClick={() => setPhotoFile(null)}
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            <div className="preview-box">
              <div className="preview-top">
                <span>Estimated urgency</span>
                <span>{previewUrgency} / 100</span>
              </div>
              <SegmentedUrgency score={previewUrgency} />
            </div>

            <div>
              <button type="submit" className="pill-btn" disabled={submitting}>
                {submitting ? 'Posting donation...' : 'Post donation →'}
              </button>
            </div>

            {error && <div className="error-banner">{error}</div>}

            {created && (
              <div className="result-banner">
                <strong>Donation posted (201 Created)</strong>
                <div>
                  ID: <code>{created.donationId}</code>
                </div>
                <div>
                  Urgency: <strong>{created.urgency_score}</strong> · Safe until{' '}
                  <strong>{formatSafeUntil(created.safe_until)}</strong>
                </div>
                <div>
                  <Link className="pill-btn-outline" to="/donations?status=OPEN">
                    View in Open donations →
                  </Link>
                </div>
              </div>
            )}
          </form>

          <aside className="chefbot-card" aria-labelledby="chefbot-heading">
            <div className="chefbot-head">
              <span className="chefbot-badge" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <SparkIcon size={13} /> Amazon Bedrock · ChefBot
              </span>
              <h2 id="chefbot-heading">Food safety &amp; zero waste tips</h2>
              <p>Instant packaging and temperature guidance before your pickup window starts.</p>
            </div>

            <div className="chefbot-body">
              <div className="chefbot-context" role="group" aria-label="ChefBot answer context">
                <label className="ctx-field">
                  <span>Food category</span>
                  <select
                    value={botFoodType}
                    onChange={(e) => setBotFoodType(e.target.value)}
                  >
                    {FOOD_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ctx-field">
                  <span>Portions</span>
                  <input
                    type="number"
                    min="1"
                    max="5000"
                    step="1"
                    value={botPortions}
                    onChange={(e) => setBotPortions(e.target.value)}
                  />
                </label>
                <label className="ctx-field">
                  <span>Ambient temp (°C)</span>
                  <input
                    type="number"
                    min="-10"
                    max="60"
                    step="1"
                    value={botTemp}
                    onChange={(e) => setBotTemp(e.target.value)}
                  />
                </label>
                <div className="ctx-field">
                  <span className="field-label" id="bot-tone-label">
                    Tone
                  </span>
                  <div className="tone-toggle" role="group" aria-labelledby="bot-tone-label">
                    {BOT_TONES.map((tone) => (
                      <button
                        key={tone.value}
                        type="button"
                        aria-pressed={botTone === tone.value}
                        onClick={() => setBotTone(tone.value)}
                      >
                        {tone.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="chip-row">
                {CHEFBOT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="prompt-chip"
                    disabled={botLoading}
                    onClick={() => {
                      setQuestion(preset)
                      runChefBot(preset)
                    }}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <form className="form-grid" onSubmit={handleAskChefBot}>
                <div className="form-field">
                  <label htmlFor="chefbot-q">Ask a custom question</label>
                  <input
                    id="chefbot-q"
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="e.g. How should we pack 40 portions of hot dal?"
                  />
                </div>
                <div>
                  <button type="submit" className="pill-btn-outline" disabled={botLoading}>
                    {botLoading ? 'Asking ChefBot...' : 'Get safety tip'}
                  </button>
                </div>
              </form>

              {botError && (
                <div className="error-banner" style={{ marginTop: '14px' }}>
                  {botError}
                </div>
              )}

              {botTips && (
                <div className="chefbot-tips">
                  <div className="chefbot-tip">
                    <strong>Food safety tip</strong>
                    {botTips.safety_tip}
                  </div>
                  {Array.isArray(botTips.checklist) && botTips.checklist.length > 0 && (
                    <div className="chefbot-tip">
                      <strong>Step-by-step checklist</strong>
                      <ol className="chefbot-checklist">
                        {botTips.checklist.map((step, index) => (
                          <li key={index}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                  <div className="chefbot-tip">
                    <strong>Zero waste idea</strong>
                    {botTips.zero_waste_idea}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>
      <Footer />
    </div>
  )
}
