import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BedDouble, Plus } from 'lucide-react'
import { useStore } from '../context/Store'
import { Badge, Button, Drawer, EmptyState, Field, Modal, PageHeader, Select, TextInput, statusTone } from '../components/ui'
import { useTitle } from '../lib/useTitle'
import { TODAY, cx, inr } from '../lib/format'

const bedTone = {
  Occupied: 'border-brand/20 bg-brand-soft',
  Vacant: 'border-dashed border-line bg-white hover:border-brand',
  Maintenance: 'border-gold/30 bg-gold-soft',
}

export default function Rooms() {
  useTitle('Rooms & Beds')
  const store = useStore()
  const [params, setParams] = useSearchParams()
  const [propertyId, setPropertyId] = useState(params.get('property') || 'all')
  const [status, setStatus] = useState(params.get('status') || 'All')
  const [type, setType] = useState('All')
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [roomForm, setRoomForm] = useState({ propertyId: store.properties[0]?.id || '', number: '', floor: '1', type: 'Double', rent: '14000' })
  const [activeBed, setActiveBed] = useState(null)
  const [mode, setMode] = useState('new')
  const [tenantId, setTenantId] = useState('')
  const [person, setPerson] = useState({ name: '', phone: '', email: '', occupation: '', company: '', rent: '', deposit: '', moveIn: TODAY, kyc: 'Pending' })

  const focusRoom = params.get('room')

  const visible = useMemo(() => {
    return store.rooms.filter((room) => {
      const property = store.properties.find((item) => item.id === room.propertyId)
      if (propertyId !== 'all' && room.propertyId !== propertyId) return false
      if (type !== 'All' && room.type !== type) return false
      const tenantNames = room.beds
        .map((bed) => store.tenants.find((tenant) => tenant.id === bed.tenantId)?.name || '')
        .join(' ')
      const haystack = `${property?.name || ''} ${room.number} ${tenantNames}`.toLowerCase()
      if (query && !haystack.includes(query.toLowerCase())) return false
      if (status !== 'All' && !room.beds.some((bed) => bed.status === status)) return false
      if (focusRoom && query === '' && propertyId === 'all' && room.id !== focusRoom && status === 'All') return true
      return true
    })
  }, [focusRoom, propertyId, query, status, store.properties, store.rooms, store.tenants, type])

  const grouped = useMemo(() => {
    const ids = [...new Set(visible.map((room) => room.propertyId))]
    return ids.map((id) => ({
      property: store.properties.find((item) => item.id === id),
      rooms: visible.filter((room) => room.propertyId === id).sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true })),
    }))
  }, [store.properties, visible])

  const openBed = (room, bed) => {
    if (bed.status === 'Maintenance') return
    setActiveBed({ room, bed })
    setMode('new')
    setTenantId(store.tenants.find((tenant) => tenant.status !== 'Moved out')?.id || '')
    setPerson({
      name: '',
      phone: '',
      email: '',
      occupation: '',
      company: '',
      rent: String(room.rent),
      deposit: String(room.rent * 2),
      moveIn: TODAY,
      kyc: 'Pending',
    })
  }

  const allocate = (event) => {
    event.preventDefault()
    if (!activeBed) return
    if (activeBed.bed.status !== 'Vacant') return
    if (mode === 'move') {
      store.transferTenant(tenantId, activeBed.room.id, activeBed.bed.id)
    } else {
      if (!person.name.trim() || !person.phone.trim()) return
      store.addTenant({ ...person, roomId: activeBed.room.id, bedId: activeBed.bed.id })
    }
    setActiveBed(null)
  }

  const saveRoom = (event) => {
    event.preventDefault()
    if (!roomForm.number.trim() || !roomForm.propertyId) return
    const created = store.addRoom(roomForm)
    if (created) {
      setAdding(false)
      setPropertyId(created.propertyId)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Inventory"
        title="Rooms & Beds"
        description="See what is filled, what can be sold, and what is waiting on maintenance."
        actions={<Button onClick={() => setAdding(true)}><Plus className="size-4" /> Add room</Button>}
      />

      <div className="mb-5 grid gap-2 rounded-2xl border border-line bg-card p-3 md:grid-cols-4">
        <Select value={propertyId} onChange={(event) => { setPropertyId(event.target.value); setParams({}) }} aria-label="Property">
          <option value="all">All properties</option>
          {store.properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
        </Select>
        <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Bed status">
          <option>All</option><option>Vacant</option><option>Occupied</option><option>Maintenance</option>
        </Select>
        <Select value={type} onChange={(event) => setType(event.target.value)} aria-label="Room type">
          <option>All</option><option>Single</option><option>Double</option><option>Triple</option><option>Dorm</option>
        </Select>
        <TextInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Room or resident" aria-label="Search rooms" />
      </div>

      {grouped.length === 0 ? (
        <EmptyState icon={BedDouble} title="No rooms match" body="Change the property or bed status filter." />
      ) : (
        <div className="space-y-8">
          {grouped.map(({ property, rooms }) => (
            <section key={property?.id || 'unknown'}>
              <div className="mb-3 flex items-center gap-2">
                <span className="size-2.5 rounded-full" style={{ background: property?.accent || '#1b6b54' }} />
                <h2 className="text-sm font-semibold">{property?.name}</h2>
                <span className="text-xs text-muted">{property?.area}</span>
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {rooms.map((room) => (
                  <article key={room.id} id={room.id} className={cx('rounded-2xl border border-line bg-card p-4', focusRoom === room.id && 'ring-2 ring-brand/40')}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold">Room {room.number}</h3>
                        <p className="text-xs text-muted">Floor {room.floor} · {room.type} · {inr(room.rent)} / bed</p>
                      </div>
                      <Badge>{room.beds.filter((bed) => bed.status === 'Occupied').length}/{room.beds.length}</Badge>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {room.beds.map((bed) => {
                        const tenant = store.tenants.find((item) => item.id === bed.tenantId)
                        return (
                          <button
                            key={bed.id}
                            type="button"
                            onClick={() => bed.status === 'Occupied' ? setActiveBed({ room, bed, tenant }) : openBed(room, bed)}
                            className={cx('rounded-xl border px-3 py-2.5 text-left', bedTone[bed.status])}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">Bed {bed.label}</span>
                              <Badge tone={statusTone(bed.status)}>{bed.status}</Badge>
                            </div>
                            <div className="mt-1 truncate text-sm font-semibold">{tenant?.name || (bed.status === 'Maintenance' ? 'Out of service' : 'Available')}</div>
                          </button>
                        )
                      })}
                    </div>
                    {room.beds.some((bed) => bed.status === 'Maintenance') ? (
                      <button
                        type="button"
                        className="mt-3 text-xs font-semibold text-gold"
                        onClick={() => {
                          const bed = room.beds.find((item) => item.status === 'Maintenance')
                          store.setBedStatus(room.id, bed.id, 'Vacant')
                        }}
                      >
                        Mark maintenance bed available
                      </button>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <Drawer
        open={Boolean(activeBed?.tenant)}
        title={activeBed?.tenant?.name || ''}
        subtitle={activeBed ? `${activeBed.room ? `Room ${activeBed.room.number}` : ''} · Bed ${activeBed.bed.label}` : ''}
        onClose={() => setActiveBed(null)}
        footer={
          <Button variant="secondary" onClick={() => { setParams({ }); window.location.assign(`/tenants?tenant=${activeBed?.tenant?.id}`) }}>
            Open full profile
          </Button>
        }
      >
        {activeBed?.tenant ? (
          <div className="space-y-3 text-sm">
            <p>{activeBed.tenant.occupation} at {activeBed.tenant.company}.</p>
            <p className="text-muted">{activeBed.tenant.phone}<br />{activeBed.tenant.email}</p>
            <p>Rent {inr(activeBed.tenant.rent)} · deposit {inr(activeBed.tenant.deposit)}</p>
            <Badge tone={statusTone(activeBed.tenant.status)}>{activeBed.tenant.status}</Badge>
          </div>
        ) : null}
      </Drawer>

      <Modal
        open={Boolean(activeBed) && !activeBed?.tenant && activeBed?.bed?.status === 'Vacant'}
        title={`Allocate bed ${activeBed?.bed?.label || ''}`}
        subtitle={activeBed ? `Room ${activeBed.room.number} · ${inr(activeBed.room.rent)} per bed` : ''}
        onClose={() => setActiveBed(null)}
        footer={<><Button variant="secondary" onClick={() => setActiveBed(null)}>Cancel</Button><Button type="submit" form="allocate-form">Allocate</Button></>}
      >
        <form id="allocate-form" className="space-y-3" onSubmit={allocate}>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#ebe4d8] p-1">
            {[['new', 'New resident'], ['move', 'Move existing']].map(([value, label]) => (
              <button key={value} type="button" onClick={() => setMode(value)} className={cx('rounded-lg py-2 text-sm font-semibold', mode === value ? 'bg-card shadow-sm' : 'text-muted')}>{label}</button>
            ))}
          </div>
          {mode === 'move' ? (
            <Field label="Resident">
              <Select value={tenantId} onChange={(event) => setTenantId(event.target.value)}>
                {store.tenants.filter((tenant) => tenant.status !== 'Moved out').map((tenant) => (
                  <option key={tenant.id} value={tenant.id}>{tenant.name}</option>
                ))}
              </Select>
            </Field>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name"><TextInput required value={person.name} onChange={(event) => setPerson({ ...person, name: event.target.value })} /></Field>
              <Field label="Phone"><TextInput required value={person.phone} onChange={(event) => setPerson({ ...person, phone: event.target.value })} /></Field>
              <Field label="Email"><TextInput value={person.email} onChange={(event) => setPerson({ ...person, email: event.target.value })} /></Field>
              <Field label="Work or study"><TextInput value={person.occupation} onChange={(event) => setPerson({ ...person, occupation: event.target.value })} /></Field>
              <Field label="Rent"><TextInput type="number" value={person.rent} onChange={(event) => setPerson({ ...person, rent: event.target.value })} /></Field>
              <Field label="Deposit"><TextInput type="number" value={person.deposit} onChange={(event) => setPerson({ ...person, deposit: event.target.value })} /></Field>
            </div>
          )}
        </form>
      </Modal>

      <Modal
        open={adding}
        title="Add a room"
        subtitle="Beds are created from the sharing type."
        onClose={() => setAdding(false)}
        footer={<><Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" form="room-form">Save room</Button></>}
      >
        <form id="room-form" className="grid gap-3 sm:grid-cols-2" onSubmit={saveRoom}>
          <div className="sm:col-span-2">
            <Field label="Property">
              <Select value={roomForm.propertyId} onChange={(event) => setRoomForm({ ...roomForm, propertyId: event.target.value })}>
                {store.properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Room number"><TextInput required value={roomForm.number} onChange={(event) => setRoomForm({ ...roomForm, number: event.target.value })} placeholder="204" /></Field>
          <Field label="Floor"><TextInput type="number" value={roomForm.floor} onChange={(event) => setRoomForm({ ...roomForm, floor: event.target.value })} /></Field>
          <Field label="Type">
            <Select value={roomForm.type} onChange={(event) => setRoomForm({ ...roomForm, type: event.target.value })}>
              <option>Single</option><option>Double</option><option>Triple</option><option>Dorm</option>
            </Select>
          </Field>
          <Field label="Rent per bed"><TextInput type="number" value={roomForm.rent} onChange={(event) => setRoomForm({ ...roomForm, rent: event.target.value })} /></Field>
        </form>
      </Modal>
    </div>
  )
}
