import { BrandMark } from './Icons.jsx'
import './Navbar.css'

export default function Footer() {
  return (
    <footer className="site-footer">
      <div>
        <div className="footer-brand">
          <BrandMark size={20} />
          AnnSetu
        </div>
        <div className="footer-tagline">Every meal deserves a destination.</div>
      </div>
      <div className="footer-copy">© 2026 AnnSetu</div>
    </footer>
  )
}
