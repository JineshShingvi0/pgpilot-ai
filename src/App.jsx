
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { StoreProvider } from './context/Store'
import { Shell } from './components/Shell'

import Dashboard from './pages/Dashboard'
import Properties from './pages/Properties'
import Rooms from './pages/Rooms'
import Tenants from './pages/Tenants'
import Payments from './pages/Payments'
import Complaints from './pages/Complaints'

function Placeholder({ title }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-8">
      <h1 className="text-2xl font-bold text-ink">{title}</h1>
      <p className="mt-2 text-sm text-muted">
        This section is part of the PGPilot AI prototype and is coming soon.
      </p>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <StoreProvider>
        <Shell>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/properties" element={<Properties />} />
            <Route path="/rooms" element={<Rooms />} />
            <Route path="/tenants" element={<Tenants />} />
            <Route path="/payments" element={<Payments />} />
            <Route path="/complaints" element={<Complaints />} />
            <Route path="/actions" element={<Placeholder title="Action Centre" />} />
            <Route path="/analytics" element={<Placeholder title="Analytics" />} />
            <Route path="/copilot" element={<Placeholder title="AI Copilot" />} />
            <Route path="*" element={<Placeholder title="Page not found" />} />
          </Routes>
        </Shell>
      </StoreProvider>
    </BrowserRouter>
  )
}
