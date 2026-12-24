import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MessageSquareWarning, Plus } from 'lucide-react'
import { useStore } from '../context/Store'
import { Button, Drawer, EmptyState, Field, Modal, PageHeader, Select, TextArea, TextInput } from '../components/ui'
import { useTitle } from '../lib/useTitle'
import { TODAY, daysBetween, formatDate } from '../lib/format'

const columns = ['Open', 'In progress', 'Resolved']

export default function Complaints() {
  useTitle('Complaints')
  const store = useStore()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [propertyId, setPropertyId] = useState('all')
  const [priority, setPriority] = useState('All')
  const [category, setCategory] = useState('All')
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({
    tenantId: store.tenants[0]?.id || '',
    title: '',
    category: 'Maintenance',
    priority: 'Medium',
    assignee: 'Facility team',
    description: '',
  })

  const focus = params.get('focus')
  const selected = store.complaints.find((item) => item.id === focus) || null
  const categories = ['All', ...new Set(store.complaints.map((item) => item.category))]

  useEffect(() => {
    if (focus) setPriority('All')
  }, [focus])

  const filtered = useMemo(() => {
    return store.complaints.filter((item) => {
      const tenant = store.tenants.find((person) => person.id === item.tenantId)
      const haystack = `${item.title} ${item.description} ${tenant?.name || ''} ${item.category}`.toLowerCase()
      if (query && !haystack.includes(query.toLowerCase())) return false
      if (propertyId !== 'all' && item.propertyId !== propertyId) return false
      if (priority !== 'All' && item.priority !== priority) return false
      if (category !== 'All' && item.category !== category) return false
      return true
    })
  }, [category, priority, propertyId, query, store.complaints, store.tenants])

  const submit = (event) => {
    event.preventDefault()
    if (!form.title.trim() || !form.description.trim()) return
    const created = store.addComplaint(form)
    setAdding(false)
    if (created) setParams({ focus: created.id })
  }

  return (
    <div>
      <PageHeader
        eyebrow="Care"
        title="Complaints"
        description="Track what residents raised, who owns it, and what is still open."
        actions={<Button onClick={() => setAdding(true)}><Plus className="size-4" /> Log complaint</Button>}
      />

      <div className="mb-4 grid gap-2 rounded-2xl border border-line bg-card p-3 lg:grid-cols-4">
        <TextInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search complaints or residents" aria-label="Search complaints" />
        <Select value={propertyId} onChange={(event) => setPropertyId(event.target.value)} aria-label="Property">
          <option value="all">All properties</option>
          {store.properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
        </Select>
        <Select value={priority} onChange={(event) => setPriority(event.target.value)} aria-label="Priority">
          <option>All</option><option>High</option><option>Medium</option><option>Low</option>
        </Select>
        <Select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category">
          {categories.map((item) => <option key={item}>{item}</option>)}
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={MessageSquareWarning} title="No complaints" body="Nothing matches these filters." />
      ) : (
        <div className="grid gap-4 xl:grid-cols-3">
          {columns.map((column) => {
            const items = filtered.filter((item) => item.status === column).sort((a, b) => b.created.localeCompare(a.created))
            return (
              <section key={column} className="rounded-2xl bg-[#ebe6dc] p-3">
                <header className="mb-3 flex items-center justify-between px-1">
                  <h2 className="text-sm font-semibold">{column}</h2>
                  <span className="rounded-full bg-card px-2 py-0.5 text-xs font-semibold tabular-nums">{items.length}</span>
                </header>
                <div className="scroll-thin max-h-[720px] space-y-3 overflow-y-auto pr-1">
                  {items.length === 0 ? <p className="px-1 py-6 text-center text-sm text-muted">Nothing here.</p> : null}
                  {items.map((item) => {
                    const tenant = store.tenants.find((person) => person.id === item.tenantId)
                    const property = store.properties.find((home) => home.id === item.propertyId)
                    return (
                      <article key={item.id} className={`rounded-2xl border bg-card p-3 ${item.priority === 'High' ? 'border-danger/30' : 'border-line'}`}>
                        <button type="button" className="w-full text-left" onClick={() => setParams({ focus: item.id })}>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold leading-5">{item.title}</h3>
                            <Badge priority={item.priority} />
                          </div>
                          <p className="mt-2 text-xs text-muted">{tenant?.name} · {property?.name}</p>
                          <p className="mt-1 text-xs text-faint">{item.category} · {daysBetween(item.created, item.resolvedOn || TODAY)}d {item.status === 'Resolved' ? 'to close' : 'open'}</p>
                        </button>
                        <div className="mt-3 flex gap-2">
                          {item.status === 'Open' ? <Button size="sm" variant="secondary" onClick={() => store.setComplaintStatus(item.id, 'In progress')}>Start</Button> : null}
                          {item.status !== 'Resolved' ? <Button size="sm" variant="subtle" onClick={() => store.setComplaintStatus(item.id, 'Resolved')}>Resolve</Button> : null}
                          {item.status === 'Resolved' ? <Button size="sm" variant="ghost" onClick={() => store.setComplaintStatus(item.id, 'Open')}>Reopen</Button> : null}
                        </div>
                      </article>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      )}

      <Drawer open={Boolean(selected)} title={selected?.title || ''} subtitle={selected ? `${selected.category} · ${selected.assignee}` : ''} onClose={() => setParams({})}>
        {selected ? (
          <div className="space-y-4 text-sm leading-6">
            <div className="flex gap-2">
              <Badge priority={selected.priority} />
              <span className="rounded-full bg-[#eeeae3] px-2 py-0.5 text-[11px] font-semibold">{selected.status}</span>
            </div>
            <p>{selected.description}</p>
            <p className="text-muted">
              {store.tenants.find((tenant) => tenant.id === selected.tenantId)?.name} · room {selected.roomNumber || '—'}
              <br />Opened {formatDate(selected.created)}
              {selected.resolvedOn ? ` · resolved ${formatDate(selected.resolvedOn)}` : ''}
            </p>
            <div className="flex flex-wrap gap-2">
              {selected.status !== 'In progress' && selected.status !== 'Resolved' ? <Button size="sm" onClick={() => store.setComplaintStatus(selected.id, 'In progress')}>Mark in progress</Button> : null}
              {selected.status !== 'Resolved' ? <Button size="sm" variant="subtle" onClick={() => store.setComplaintStatus(selected.id, 'Resolved')}>Resolve</Button> : null}
              {selected.status === 'Resolved' ? <Button size="sm" variant="secondary" onClick={() => store.setComplaintStatus(selected.id, 'Open')}>Reopen</Button> : null}
            </div>
          </div>
        ) : null}
      </Drawer>

      <Modal
        open={adding}
        title="Log a complaint"
        onClose={() => setAdding(false)}
        footer={<><Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" form="complaint-form">Save</Button></>}
      >
        <form id="complaint-form" className="grid gap-3" onSubmit={submit}>
          <Field label="Resident">
            <Select value={form.tenantId} onChange={(event) => setForm({ ...form, tenantId: event.target.value })}>
              {store.tenants.filter((tenant) => tenant.status !== 'Moved out').map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
            </Select>
          </Field>
          <Field label="Title"><TextInput required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="What happened?" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category">
              <Select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
                {['Maintenance', 'Housekeeping', 'Food', 'Wi-Fi', 'Billing', 'Security'].map((item) => <option key={item}>{item}</option>)}
              </Select>
            </Field>
            <Field label="Priority">
              <Select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
                <option>Low</option><option>Medium</option><option>High</option>
              </Select>
            </Field>
          </div>
          <Field label="Owner"><TextInput value={form.assignee} onChange={(event) => setForm({ ...form, assignee: event.target.value })} /></Field>
          <Field label="Details"><TextArea required value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field>
        </form>
      </Modal>
    </div>
  )
}

function Badge({ priority }) {
  const tone = priority === 'High' ? 'bg-danger-soft text-danger' : priority === 'Medium' ? 'bg-gold-soft text-gold' : 'bg-info-soft text-info'
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{priority}</span>
}
