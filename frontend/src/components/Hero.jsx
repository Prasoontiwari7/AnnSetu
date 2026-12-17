import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import './Hero.css'

const POSTER = '/hero/annsetu-hero-poster-frame.jpg'
const SILENT_FILM = '/hero/annsetu-hero-web.mp4'
const FILM_LABEL = 'A volunteer cycles surplus food across town at sunset'

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function Hero() {
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion)
  const [videoFailed, setVideoFailed] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReducedMotion(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const showPoster = reducedMotion || videoFailed

  return (
    <section className="hero" aria-labelledby="hero-heading">
      <div className="hero-stage">
        {showPoster ? (
          <img className="hero-bg-media" src={POSTER} alt={FILM_LABEL} />
        ) : (
          <video
            className="hero-bg-media"
            src={SILENT_FILM}
            poster={POSTER}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            aria-label={FILM_LABEL}
            onError={() => setVideoFailed(true)}
          />
        )}

        <div className="hero-scrim" aria-hidden="true" />

        <div className="hero-overlay">
          <div className="hero-pill">
            <span className="hero-pulse" aria-hidden="true" />
            Real-time food rescue network
          </div>
          <h1 id="hero-heading">
            <span className="line-light">Small efforts.</span>
            <span className="line-coral">Big change.</span>
          </h1>
          <p className="subline">Every meal we rescue reaches someone who needs it.</p>
          <div className="actions">
            <Link className="btn btn-light" to="/donate">
              Donate food <span aria-hidden="true">→</span>
            </Link>
            <Link className="btn btn-glass" to="/donations">
              Find donations
            </Link>
          </div>
        </div>

        <div className="hero-meta-strip" aria-hidden="true">
          <span>Urgency-scored</span>
          <span className="hero-meta-sep">·</span>
          <span>NGO &amp; volunteer dispatch</span>
        </div>
      </div>
    </section>
  )
}
