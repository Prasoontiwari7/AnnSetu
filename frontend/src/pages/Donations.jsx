import DonationsFeed from '../components/DonationsFeed.jsx'
import Footer from '../components/Footer.jsx'
import Navbar from '../components/Navbar.jsx'
import './Pages.css'

export default function Donations() {
  return (
    <>
      <Navbar />
      <main className="page-main">
        <div className="container">
          <div className="page-header">
            <h1>Live donations</h1>
            <p className="page-sub">
              Sorted by urgency and safe-until window. Claim open listings or mark pickups
              delivered.
            </p>
          </div>
          <DonationsFeed />
        </div>
      </main>
      <Footer />
    </>
  )
}
