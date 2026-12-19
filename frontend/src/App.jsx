import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { getStoredSession, subscribeAuth } from './lib/auth.js'
import Donate from './pages/Donate.jsx'
import Donations from './pages/Donations.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Home from './pages/Home.jsx'

function DonateRoute({ session }) {
  const role = session?.user?.role
  if (session && (role === 'ngo' || role === 'volunteer')) {
    return <Navigate to="/dashboard" replace />
  }
  return <Donate />
}

function DonationsRoute({ session }) {
  const role = session?.user?.role
  if (session && (role === 'donor' || role === 'restaurant')) {
    return <Navigate to="/dashboard" replace />
  }
  return <Donations />
}

export default function App() {
  const [session, setSession] = useState(getStoredSession)

  useEffect(() => subscribeAuth(setSession), [])

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/donate" element={<DonateRoute session={session} />} />
        <Route path="/donations" element={<DonationsRoute session={session} />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/ngos" element={<Navigate to="/donations?status=OPEN" replace />} />
        <Route path="/volunteers" element={<Navigate to="/donations?status=CLAIMED" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
