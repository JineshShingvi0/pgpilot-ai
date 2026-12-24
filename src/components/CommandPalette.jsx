import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Search, UserRound } from 'lucide-react'
import { useStore } from '../context/Store'
import { cx } from '../lib/format'

const pages = [
  { label: 'Dashboard', hint: 'Occupancy and collection', to: '/' },
  { label: 'Action Centre', hint: 'Alerts and reminders', to: '/actions' },
  { label: 'Properties', hint: 'PG and hostel portfolio', to: '/properties' },
  { label: 'Rooms & Beds', hint: 'Availability and allocation', to: '/rooms' },
  { label: 'Tenants', hint: 'Resident profiles', to: '/tenants' },
  { label: 'Payments', hint: 'Rent, deposits, fines', to: '/payments' },
  { label: 'Complaints', hint: 'Tracking and resolution', to: '/complaints' },
  { label: 'Analytics', hint: 'Revenue and occupancy', to: '/analytics' },
  { label: 'AI Copilot', hint: 'Ask about this portfolio', to: '/copilot' },
]

export function CommandPalette({ open, onClose }) {
  const navigate = useNavigate()
  const { properties, tenants, rooms } = useStore()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const pageHits = pages
      .filter((page) => !q || page.label.toLowerCase().includes(q) || page.hint.toLowerCase().includes(q))
      .map((page) => ({ ...page, kind: 'Page' }))
    const propertyHits = properties
      .filter((property) => !q || `${property.name} ${property.area} ${property.city}`.toLowerCase().includes(q))
      .slice(0, 5)
      .map((property) => ({
        kind: 'Property',
        label: property.name,
        hint: `${property.area}, ${property.city}`,
        to: `/properties?property=${property.id}`,
      }))
    const tenantHits = tenants
      .filter((tenant) => tenant.status !== 'Moved out')
      .filter((tenant) => !q || `${tenant.name} ${tenant.company} ${tenant.phone}`.toLowerCase().includes(q))
      .slice(0, 6)
      .map((tenant) => ({
        kind: 'Tenant',
        label: tenant.name,
        hint: tenant.company,
        to: `/tenants?tenant=${tenant.id}`,
      }))
    const roomHits = q
      ? rooms
          .filter((room) => {
            const property = properties.find((item) => item.id === room.propertyId)
            return `${property?.name || ''} ${room.number}`.toLowerCase().includes(q)
          })
          .slice(0, 4)
          .map((room) => {
            const property = properties.find((item) => item.id === room.propertyId)
            return {
              kind: 'Room',
              label: `Room ${room.number}`,
              hint: property?.name,
              to: `/rooms?property=${room.propertyId}&room=${room.id}`,
            }
          })
      : []
    const merged = q ? [...pageHits, ...propertyHits, ...tenantHits, ...roomHits] : pageHits
    return merged.slice(0, 12)
  }, [properties, query, rooms, tenants])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActive(0)
  }, [open])

  useEffect(() => {
    setActive(0)
  }, [query])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActive((index) => Math.min(index + 1, Math.max(results.length - 1, 0)))
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActive((index) => Math.max(index - 1, 0))
      }
      if (event.key === 'Enter' && results[active]) {
        event.preventDefault()
        navigate(results[active].to)
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, navigate, onClose, open, results])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[70] grid place-items-start justify-center px-4 pt-[12vh]">
      <button className="absolute inset-0 bg-[#101614]/50" aria-label="Close search" onClick={onClose} />
      <div className="overlay-enter relative w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-card shadow-2xl">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="size-4 text-faint" />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search pages, properties, residents, rooms"
            className="h-14 w-full bg-transparent text-sm outline-none placeholder:text-faint"
            aria-label="Search the portfolio"
          />
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="px-3 py-8 text-center text-sm text-muted">Nothing matches “{query}”.</div>
          ) : (
            results.map((result, index) => (
              <button
                key={`${result.kind}-${result.label}-${result.to}`}
                type="button"
                onMouseEnter={() => setActive(index)}
                onClick={() => {
                  navigate(result.to)
                  onClose()
                }}
                className={cx(
                  'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left',
                  index === active ? 'bg-[#f3f0e8]' : 'hover:bg-[#f7f4ee]',
                )}
              >
                <span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand">
                  {result.kind === 'Tenant' ? <UserRound className="size-4" /> : <Building2 className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{result.label}</span>
                  <span className="block truncate text-xs text-muted">{result.hint}</span>
                </span>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">{result.kind}</span>
              </button>
            ))
          )}
        </div>
        <div className="flex items-center justify-between border-t border-line px-4 py-2 text-[11px] text-faint">
          <span>↑↓ to move · Enter to open</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  )
}
