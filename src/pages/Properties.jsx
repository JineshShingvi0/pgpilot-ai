import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Building2, LayoutGrid, List, MapPin, Plus, Star } from 'lucide-react'
import { useStore } from '../context/Store'
import { Badge, Button, Drawer, EmptyState, Field, Modal, PageHeader, Select, TextInput, statusTone } from '../components/ui'
import { useTitle } from '../lib/useTitle'
import { cx, inr, pct } from '../lib/format'
import { bedStats, monthTotals } from '../lib/insights'

const types = ['All', 'PG', 'Hostel', 'Co-living']
const statuses = ['All', 'Active', 'Onboarding']

const emptyForm = {
  name: '',
  type: 'PG',
  city: '',
  area: '',
  address: '',
  manager: '',
  phone: '',
  floors: '3',
  status: 'Active',
  amenities: 'Wi-Fi, Meals, Housekeeping',
}

export default function Properties() {
  useTitle('Properties')
  const { properties, rooms, payments, addProperty } = useStore()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [type, setType] = useState('All')
  const [status, setStatus] = useState('All')
  const [city, setCity] = useState('All')
  const [view, setView] = useState('grid')
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const focus = params.get('property')

  const cities = ['All', ...new Set(properties.map((property) => property.city))]
  const filtered = useMemo(() => {
    return properties.filter((property) => {
      const haystack = `${property.name} ${property.area} ${property.address} ${property.manager}`.toLowerCase()
      if (query && !haystack.includes(query.toLowerCase())) return false
      if (type !== 'All' && property.type !== type) return false
      if (status !== 'All' && property.status !== status) return false
      if (city !== 'All' && property.city !== city) return false
      return true
    })
  }, [city, properties, query, status, type])

  const selected = properties.find((property) => property.id === focus) || null

  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }))

  const submit = (event) => {
    event.preventDefault()
    if (!form.name.trim() || !form.city.trim() || !form.area.trim()) {
      setError('Name, city, and area are required.')
      return
    }
    const created = addProperty({
      ...form,
      amenities: form.amenities.split(',').map((item) => item.trim()).filter(Boolean),
    })
    setAdding(false)
    setForm(emptyForm)
    setError('')
    if (created) setParams({ property: created.id })
  }

  return (
    <div>
      <PageHeader
        eyebrow="Portfolio"
        title="Properties"
        description="Every PG, hostel, and co-living home in the operating portfolio."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Add property
          </Button>
        }
      />

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-line bg-card p-3 lg:flex-row lg:items-center">
        <TextInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, area, or manager" aria-label="Search properties" />
        <div className="grid gap-2 sm:grid-cols-2 lg:w-auto lg:grid-cols-3">
          <Select value={city} onChange={(event) => setCity(event.target.value)} aria-label="Filter by city">
            {cities.map((item) => <option key={item}>{item}</option>)}
          </Select>
          <Select value={type} onChange={(event) => setType(event.target.value)} aria-label="Filter by type">
            {types.map((item) => <option key={item}>{item}</option>)}
          </Select>
          <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status">
            {statuses.map((item) => <option key={item}>{item}</option>)}
          </Select>
        </div>
        <div className="inline-flex rounded-xl bg-[#ebe4d8] p-1 lg:ml-auto">
          <button type="button" aria-label="Grid view" onClick={() => setView('grid')} className={cx('grid size-9 place-items-center rounded-lg', view === 'grid' ? 'bg-card shadow-sm' : 'text-muted')}>
            <LayoutGrid className="size-4" />
          </button>
          <button type="button" aria-label="List view" onClick={() => setView('list')} className={cx('grid size-9 place-items-center rounded-lg', view === 'list' ? 'bg-card shadow-sm' : 'text-muted')}>
            <List className="size-4" />
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Building2} title="No properties match" body="Try another city or clear the search." />
      ) : view === 'grid' ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((property) => {
            const stats = bedStats(rooms, property.id)
            const money = monthTotals(payments.filter((payment) => payment.propertyId === property.id), '2026-12')
            return (
              <article
                key={property.id}
                role="button"
                tabIndex={0}
                onClick={() => setParams({ property: property.id })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') setParams({ property: property.id })
                }}
                className="overflow-hidden rounded-2xl border border-line bg-card text-left shadow-[0_1px_2px_rgba(22,28,25,0.04)] transition hover:-translate-y-0.5 hover:shadow-[0_12px_30px_rgba(22,28,25,0.07)]"
              >
                <div className="h-1.5" style={{ background: property.accent }} />
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">{property.type} · {property.city}</div>
                      <h2 className="mt-1 text-lg font-semibold tracking-tight">{property.name}</h2>
                      <div className="mt-1 flex items-center gap-1 text-sm text-muted"><MapPin className="size-3.5" />{property.area}</div>
                    </div>
                    <Badge tone={statusTone(property.status)}>{property.status}</Badge>
                  </div>
                  <div className="mt-5">
                    <div className="mb-1.5 flex justify-between text-xs">
                      <span className="text-muted">Occupancy</span>
                      <span className="font-semibold tabular-nums">{pct(stats.rate)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[#efeae2]">
                      <div className="h-full rounded-full" style={{ width: `${stats.rate * 100}%`, background: property.accent }} />
                    </div>
                  </div>
                  <dl className="mt-5 grid grid-cols-3 gap-2 border-t border-line pt-4">
                    <div>
                      <dt className="text-[11px] text-muted">Beds</dt>
                      <dd className="font-semibold tabular-nums">{stats.occupied}/{stats.total}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted">December</dt>
                      <dd className="font-semibold tabular-nums">{inr(money.collected).replace('₹', '₹')}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted">Rating</dt>
                      <dd className="inline-flex items-center gap-1 font-semibold">{property.rating ? <><Star className="size-3.5 fill-gold text-gold" />{property.rating}</> : '—'}</dd>
                    </div>
                  </dl>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="scroll-thin overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wide text-faint">
              <tr>
                <th className="px-4 py-3 font-semibold">Property</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Manager</th>
                <th className="px-4 py-3 font-semibold">Occupancy</th>
                <th className="px-4 py-3 font-semibold">December</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((property) => {
                const stats = bedStats(rooms, property.id)
                const money = monthTotals(payments.filter((payment) => payment.propertyId === property.id), '2026-12')
                return (
                  <tr key={property.id} className="cursor-pointer border-b border-line last:border-0 hover:bg-[#faf7f2]" onClick={() => setParams({ property: property.id })}>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{property.name}</div>
                      <div className="text-xs text-muted">{property.area}, {property.city}</div>
                    </td>
                    <td className="px-4 py-3">{property.type}</td>
                    <td className="px-4 py-3">{property.manager}</td>
                    <td className="px-4 py-3 tabular-nums">{stats.occupied}/{stats.total}</td>
                    <td className="px-4 py-3 tabular-nums">{inr(money.collected)}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(property.status)}>{property.status}</Badge></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <Drawer
        open={Boolean(selected)}
        title={selected?.name || ''}
        subtitle={selected ? `${selected.area}, ${selected.city}` : ''}
        onClose={() => setParams({})}
      >
        {selected ? <PropertyDetail property={selected} rooms={rooms} payments={payments} /> : null}
      </Drawer>

      <Modal
        open={adding}
        title="Add a property"
        subtitle="It will show up in the portfolio immediately."
        onClose={() => { setAdding(false); setError('') }}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button>
            <Button type="submit" form="property-form">Save property</Button>
          </>
        }
      >
        <form id="property-form" className="grid gap-3 sm:grid-cols-2" onSubmit={submit}>
          <div className="sm:col-span-2">
            <Field label="Name"><TextInput value={form.name} onChange={(event) => setField('name', event.target.value)} placeholder="Maple House" /></Field>
          </div>
          <Field label="Type">
            <Select value={form.type} onChange={(event) => setField('type', event.target.value)}>
              <option>PG</option><option>Hostel</option><option>Co-living</option>
            </Select>
          </Field>
          <Field label="Status">
            <Select value={form.status} onChange={(event) => setField('status', event.target.value)}>
              <option>Active</option><option>Onboarding</option>
            </Select>
          </Field>
          <Field label="City"><TextInput value={form.city} onChange={(event) => setField('city', event.target.value)} placeholder="Bengaluru" /></Field>
          <Field label="Area"><TextInput value={form.area} onChange={(event) => setField('area', event.target.value)} placeholder="Indiranagar" /></Field>
          <div className="sm:col-span-2">
            <Field label="Address"><TextInput value={form.address} onChange={(event) => setField('address', event.target.value)} /></Field>
          </div>
          <Field label="Manager"><TextInput value={form.manager} onChange={(event) => setField('manager', event.target.value)} /></Field>
          <Field label="Phone"><TextInput value={form.phone} onChange={(event) => setField('phone', event.target.value)} /></Field>
          <div className="sm:col-span-2">
            <Field label="Amenities" hint="Separate with commas">
              <TextInput value={form.amenities} onChange={(event) => setField('amenities', event.target.value)} />
            </Field>
          </div>
          {error ? <p className="sm:col-span-2 text-sm text-danger">{error}</p> : null}
        </form>
      </Modal>
    </div>
  )
}

function PropertyDetail({ property, rooms, payments }) {
  const stats = bedStats(rooms, property.id)
  const money = monthTotals(payments.filter((payment) => payment.propertyId === property.id), '2026-12')
  const localRooms = rooms.filter((room) => room.propertyId === property.id)
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Badge tone={statusTone(property.status)}>{property.status}</Badge>
        <Badge>{property.type}</Badge>
        {property.rating ? <span className="text-sm text-muted">Rated {property.rating}</span> : null}
      </div>
      <p className="text-sm leading-6 text-muted">{property.address}. Operating since {property.since}. Managed by {property.manager} · {property.phone}.</p>
      <div className="grid grid-cols-3 gap-2">
        {[
          ['Occupancy', pct(stats.rate)],
          ['Collected', inr(money.collected)],
          ['Outstanding', inr(money.outstanding)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-[#f6f3ed] px-3 py-3">
            <div className="text-[11px] text-muted">{label}</div>
            <div className="mt-1 text-sm font-semibold tabular-nums">{value}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {property.amenities.map((amenity) => (
          <span key={amenity} className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-dark">{amenity}</span>
        ))}
      </div>
      <div>
        <h3 className="text-sm font-semibold">Rooms</h3>
        <ul className="mt-2 divide-y divide-line">
          {localRooms.length === 0 ? <li className="py-3 text-sm text-muted">No rooms yet. Add them from Rooms & Beds.</li> : null}
          {localRooms.map((room) => {
            const filled = room.beds.filter((bed) => bed.status === 'Occupied').length
            return (
              <li key={room.id} className="flex items-center justify-between py-2.5 text-sm">
                <span>Room {room.number} · {room.type}</span>
                <span className="tabular-nums text-muted">{filled}/{room.beds.length} · {inr(room.rent)}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
