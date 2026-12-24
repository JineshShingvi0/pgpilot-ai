import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, Plus, Users } from 'lucide-react'
import { useStore } from '../context/Store'
import { Avatar, Badge, Button, Drawer, EmptyState, Field, Modal, PageHeader, Select, TextArea, TextInput, statusTone } from '../components/ui'
import { useTitle } from '../lib/useTitle'
import { TODAY, cx, downloadCsv, formatDate, inr } from '../lib/format'

const PAGE_SIZE = 8

export default function Tenants() {
  useTitle('Tenants')
  const store = useStore()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [propertyId, setPropertyId] = useState('all')
  const [status, setStatus] = useState('Active')
  const [sort, setSort] = useState('name')
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState(false)
  const [confirmMove, setConfirmMove] = useState(false)
  const [form, setForm] = useState(blankTenant(store))

  const focus = params.get('tenant')
  const selected = store.tenants.find((tenant) => tenant.id === focus) || null

  useEffect(() => {
    setPage(1)
  }, [query, propertyId, status, sort])

  const filtered = useMemo(() => {
    const rows = store.tenants.filter((tenant) => {
      const property = store.properties.find((item) => item.id === tenant.propertyId)
      const haystack = `${tenant.name} ${tenant.phone} ${tenant.company} ${tenant.occupation} ${property?.name || ''}`.toLowerCase()
      if (query && !haystack.includes(query.toLowerCase())) return false
      if (propertyId !== 'all' && tenant.propertyId !== propertyId) return false
      if (status !== 'All' && tenant.status !== status) return false
      return true
    })
    rows.sort((a, b) => {
      if (sort === 'rent') return b.rent - a.rent
      if (sort === 'moveIn') return b.moveIn.localeCompare(a.moveIn)
      return a.name.localeCompare(b.name)
    })
    return rows
  }, [propertyId, query, sort, status, store.properties, store.tenants])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const view = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const book = store.tenants.filter((tenant) => tenant.status !== 'Moved out' && (propertyId === 'all' || tenant.propertyId === propertyId))

  const vacantBeds = store.rooms.flatMap((room) =>
    room.beds.filter((bed) => bed.status === 'Vacant').map((bed) => ({ room, bed })),
  )

  const exportRows = () => {
    downloadCsv('pgpilot-tenants.csv', [
      ['Name', 'Phone', 'Property', 'Room', 'Rent', 'Status', 'KYC'],
      ...filtered.map((tenant) => {
        const property = store.properties.find((item) => item.id === tenant.propertyId)
        const room = store.rooms.find((item) => item.id === tenant.roomId)
        return [tenant.name, tenant.phone, property?.name || '', room?.number || '', tenant.rent, tenant.status, tenant.kyc]
      }),
    ])
  }

  const submit = (event) => {
    event.preventDefault()
    const [roomId, bedId] = form.bed.split('|')
    const created = store.addTenant({ ...form, roomId, bedId })
    if (created) {
      setAdding(false)
      setParams({ tenant: created.id })
      setForm(blankTenant(store))
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Residents"
        title="Tenants"
        description="Profiles, stay details, and the people currently on the rent roll."
        actions={
          <>
            <Button variant="secondary" onClick={exportRows}><Download className="size-4" /> Export</Button>
            <Button onClick={() => { setForm(blankTenant(store)); setAdding(true) }} disabled={!vacantBeds.length}><Plus className="size-4" /> Add tenant</Button>
          </>
        }
      />

      <section className="mb-5 grid gap-3 sm:grid-cols-3">
        {[
          ['On this roll', book.length],
          ['Serving notice', book.filter((tenant) => tenant.status === 'Notice').length],
          ['Monthly rent', inr(book.reduce((total, tenant) => total + tenant.rent, 0))],
        ].map(([label, value]) => (
          <article key={label} className="rounded-2xl border border-line bg-card px-4 py-4">
            <div className="text-xs text-muted">{label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
          </article>
        ))}
      </section>

      <div className="mb-4 grid gap-2 rounded-2xl border border-line bg-card p-3 lg:grid-cols-4">
        <TextInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, phone, company" aria-label="Search tenants" />
        <Select value={propertyId} onChange={(event) => setPropertyId(event.target.value)} aria-label="Property">
          <option value="all">All properties</option>
          {store.properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
        </Select>
        <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Status">
          <option>Active</option><option>Notice</option><option>Moved out</option><option>All</option>
        </Select>
        <Select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort">
          <option value="name">Sort by name</option>
          <option value="rent">Sort by rent</option>
          <option value="moveIn">Sort by move-in</option>
        </Select>
      </div>

      {view.length === 0 ? (
        <EmptyState icon={Users} title="No residents match" body="Try another status or clear the search." />
      ) : (
        <div className="scroll-thin overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="border-b border-line text-[11px] uppercase tracking-wide text-faint">
              <tr>
                <th className="px-4 py-3 font-semibold">Resident</th>
                <th className="px-4 py-3 font-semibold">Property</th>
                <th className="px-4 py-3 font-semibold">Room</th>
                <th className="px-4 py-3 font-semibold">Rent</th>
                <th className="px-4 py-3 font-semibold">Due day</th>
                <th className="px-4 py-3 font-semibold">KYC</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {view.map((tenant) => {
                const property = store.properties.find((item) => item.id === tenant.propertyId)
                const room = store.rooms.find((item) => item.id === tenant.roomId)
                const bed = room?.beds.find((item) => item.id === tenant.bedId)
                return (
                  <tr key={tenant.id} className="cursor-pointer border-b border-line last:border-0 hover:bg-[#faf7f2]" onClick={() => { setConfirmMove(false); setParams({ tenant: tenant.id }) }}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={tenant.name} color={tenant.color} size="sm" />
                        <div>
                          <div className="font-semibold">{tenant.name}</div>
                          <div className="text-xs text-muted">{tenant.occupation}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">{property?.name}</td>
                    <td className="px-4 py-3">{room ? `${room.number}${bed ? bed.label : ''}` : '—'}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{inr(tenant.rent)}</td>
                    <td className="px-4 py-3 tabular-nums">{tenant.dueDay}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(tenant.kyc)}>{tenant.kyc}</Badge></td>
                    <td className="px-4 py-3"><Badge tone={statusTone(tenant.status)}>{tenant.status}</Badge></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between text-sm text-muted">
        <span>{filtered.length} residents</span>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
          <span className="tabular-nums">{page} / {pages}</span>
          <Button variant="secondary" size="sm" disabled={page === pages} onClick={() => setPage((value) => value + 1)}>Next</Button>
        </div>
      </div>

      <Drawer
        open={Boolean(selected)}
        title={selected?.name || ''}
        subtitle={selected ? `${selected.occupation} · ${selected.company}` : ''}
        onClose={() => setParams({})}
        footer={
          selected && selected.status !== 'Moved out' ? (
            confirmMove ? (
              <>
                <Button variant="secondary" onClick={() => setConfirmMove(false)}>Keep resident</Button>
                <Button variant="danger" onClick={() => { store.moveOut(selected.id); setConfirmMove(false) }}>Confirm move-out</Button>
              </>
            ) : (
              <Button variant="secondary" onClick={() => setConfirmMove(true)}>Record move-out</Button>
            )
          ) : null
        }
      >
        {selected ? <TenantProfile tenant={selected} store={store} /> : null}
      </Drawer>

      <Modal
        open={adding}
        title="Add a tenant"
        subtitle="They will be placed on a vacant bed."
        onClose={() => setAdding(false)}
        wide
        footer={<><Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" form="tenant-form">Save tenant</Button></>}
      >
        <form id="tenant-form" className="grid gap-3 sm:grid-cols-2" onSubmit={submit}>
          <Field label="Full name"><TextInput required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
          <Field label="Phone"><TextInput required value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field>
          <Field label="Email"><TextInput value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field>
          <Field label="Work or study"><TextInput value={form.occupation} onChange={(event) => setForm({ ...form, occupation: event.target.value })} /></Field>
          <div className="sm:col-span-2">
            <Field label="Vacant bed">
              <Select value={form.bed} onChange={(event) => setForm({ ...form, bed: event.target.value })}>
                {vacantBeds.map(({ room, bed }) => {
                  const property = store.properties.find((item) => item.id === room.propertyId)
                  return <option key={bed.id} value={`${room.id}|${bed.id}`}>{property?.name} · Room {room.number}{bed.label} · {inr(room.rent)}</option>
                })}
              </Select>
            </Field>
          </div>
          <Field label="Rent"><TextInput type="number" value={form.rent} onChange={(event) => setForm({ ...form, rent: event.target.value })} /></Field>
          <Field label="Deposit"><TextInput type="number" value={form.deposit} onChange={(event) => setForm({ ...form, deposit: event.target.value })} /></Field>
          <div className="sm:col-span-2">
            <Field label="Notes"><TextArea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field>
          </div>
        </form>
      </Modal>
    </div>
  )
}

function blankTenant(store) {
  const first = store.rooms.flatMap((room) => room.beds.filter((bed) => bed.status === 'Vacant').map((bed) => ({ room, bed })))[0]
  return {
    name: '',
    phone: '',
    email: '',
    occupation: '',
    company: '',
    bed: first ? `${first.room.id}|${first.bed.id}` : '',
    rent: first ? String(first.room.rent) : '',
    deposit: first ? String(first.room.rent * 2) : '',
    moveIn: TODAY,
    kyc: 'Pending',
    notes: '',
  }
}

function TenantProfile({ tenant, store }) {
  const property = store.properties.find((item) => item.id === tenant.propertyId)
  const room = store.rooms.find((item) => item.id === tenant.roomId)
  const bed = room?.beds.find((item) => item.id === tenant.bedId)
  const history = store.payments.filter((payment) => payment.tenantId === tenant.id).slice(0, 5)
  const issues = store.complaints.filter((item) => item.tenantId === tenant.id).slice(0, 4)
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Avatar name={tenant.name} color={tenant.color} size="lg" />
        <div>
          <Badge tone={statusTone(tenant.status)}>{tenant.status}</Badge>
          <div className="mt-2 text-sm text-muted">{property?.name} · Room {room?.number || '—'}{bed ? bed.label : ''}</div>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        {[
          ['Phone', tenant.phone],
          ['Email', tenant.email],
          ['Moved in', formatDate(tenant.moveIn)],
          ['Due day', tenant.dueDay],
          ['Rent', inr(tenant.rent)],
          ['Deposit', inr(tenant.deposit)],
          ['KYC', tenant.kyc],
          ['Company', tenant.company],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-[11px] uppercase tracking-wide text-faint">{label}</dt>
            <dd className="mt-0.5 font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {tenant.notes ? <p className="rounded-xl bg-[#f6f3ed] px-3 py-3 text-sm leading-6">{tenant.notes}</p> : null}
      <section>
        <h3 className="text-sm font-semibold">Recent payments</h3>
        <ul className="mt-2 divide-y divide-line text-sm">
          {history.map((payment) => (
            <li key={payment.id} className="flex items-center justify-between py-2">
              <span>{payment.type} · {payment.month}</span>
              <span className={cx('font-semibold tabular-nums', payment.status !== 'Paid' && 'text-ember')}>{inr(payment.amount)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3 className="text-sm font-semibold">Complaints</h3>
        {issues.length === 0 ? <p className="mt-2 text-sm text-muted">No complaints on file.</p> : (
          <ul className="mt-2 space-y-2">
            {issues.map((item) => (
              <li key={item.id} className="rounded-xl border border-line px-3 py-2 text-sm">
                <div className="font-medium">{item.title}</div>
                <div className="text-xs text-muted">{item.status} · {formatDate(item.created)}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
