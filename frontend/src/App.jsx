import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Donate from './pages/Donate.jsx'
import Donations from './pages/Donations.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Home from './pages/Home.jsx'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/donate" element={<Donate />} />
        <Route path="/donations" element={<Donations />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/ngos" element={<Navigate to="/donations?status=OPEN" replace />} />
        <Route path="/volunteers" element={<Navigate to="/donations?status=CLAIMED" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
