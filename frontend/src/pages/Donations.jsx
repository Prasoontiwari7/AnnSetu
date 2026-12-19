import DonationsFeed from '../components/DonationsFeed.jsx'
import Footer from '../components/Footer.jsx'
import Navbar from '../components/Navbar.jsx'
import './Pages.css'

export default function Donations() {
  return (
    <div className="hero-page">
      <Navbar />
      <main className="page-shell">
        <h1 className="page-title">Donations near you</h1>
        <p className="page-sub">
          Claim a donation before its safe window closes, and check AWS commute routes from your
          GPS.
        </p>
        <DonationsFeed />
      </main>
      <Footer />
    </div>
  )
}
