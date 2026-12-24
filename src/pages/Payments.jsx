import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, Plus, Wallet } from 'lucide-react'
import { useStore } from '../context/Store'
import { Badge, Button, EmptyState, Field, Modal, PageHeader, Segmented, Select, TextInput, statusTone } from '../components/ui'
import { useTitle } from '../lib/useTitle'
import { CURRENT_MONTH, MONTHS, TODAY, downloadCsv, formatDate, formatMonth, inr } from '../lib/format'
import { monthTotals } from '../lib/insights'

const PAGE_SIZE = 8

export default function Payments() {
  useTitle('Payments')
  const store = useStore()
  const [params] = useSearchParams()
  const focus = params.get('focus')
  const [query, setQuery] = useState('')
  const [month, setMonth] = useState(CURRENT_MONTH)
  const [status, setStatus] = useState('All')
  const [type, setType] = useState('All')
  const [propertyId, setPropertyId] = useState('all')
  const [page, setPage] = useState(1)
  const [recording, setRecording] = useState(null)

  useEffect(() => {
    if (!focus) return
    const payment = store.payments.find((item) => item.id === focus)
    if (!payment) return
    setMonth(payment.month)
    setStatus('All')
    setType('All')
    setQuery('')
  }, [focus, store.payments])

  useEffect(() => setPage(1), [query, month, status, type, propertyId])

  const filtered = useMemo(() => {
    return store.payments
      .filter((payment) => {
        const tenant = store.tenants.find((item) => item.id === payment.tenantId)
        const haystack = `${tenant?.name || ''} ${payment.reference} ${payment.type}`.toLowerCase()
        if (month !== 'all' && payment.month !== month) return false
        if (status !== 'All' && payment.status !== status) return false
        if (type !== 'All' && payment.type !== type) return false
        if (propertyId !== 'all' && payment.propertyId !== propertyId) return false
        if (query && !haystack.includes(query.toLowerCase())) return false
        return true
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
  }, [month, propertyId, query, status, store.payments, store.tenants, type])

  const summarySource = store.payments.filter((payment) => payment.type === 'Rent' && (month === 'all' || payment.month === month) && (propertyId === 'all' || payment.propertyId === propertyId))
  const collected = summarySource.filter((payment) => payment.status === 'Paid').reduce((total, payment) => total + payment.amount, 0)
  const pending = summarySource.filter((payment) => payment.status === 'Pending').reduce((total, payment) => total + payment.amount, 0)
  const overdue = summarySource.filter((payment) => payment.status === 'Overdue').reduce((total, payment) => total + payment.amount, 0)
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pages)
  const view = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  useEffect(() => {
    if (!focus) return
    const index = filtered.findIndex((payment) => payment.id === focus)
    if (index >= 0) setPage(Math.floor(index / PAGE_SIZE) + 1)
  }, [filtered, focus])

  const exportRows = () => {
    downloadCsv('pgpilot-payments.csv', [
      ['Date', 'Tenant', 'Property', 'Type', 'Month', 'Method', 'Reference', 'Amount', 'Status'],
      ...filtered.map((payment) => {
        const tenant = store.tenants.find((item) => item.id === payment.tenantId)
        const property = store.properties.find((item) => item.id === payment.propertyId)
        return [payment.date, tenant?.name || '', property?.name || '', payment.type, payment.month, payment.method, payment.reference, payment.amount, payment.status]
      }),
    ])
  }

  return (
    <div>
      <PageHeader
        eyebrow="Finance"
        title="Payments"
        description="Rent, deposits, and the odd late fee — with a clear line between collected and still open."
        actions={
          <>
            <Button variant="secondary" onClick={exportRows}><Download className="size-4" /> Export</Button>
            <Button onClick={() => setRecording({ tenantId: store.tenants[0]?.id || '', type: 'Rent', amount: '', month: CURRENT_MONTH, method: 'UPI', date: TODAY })}>
              <Plus className="size-4" /> Record payment
            </Button>
          </>
        }
      />

      <section className="mb-5 grid gap-3 sm:grid-cols-3">
        {[
          ['Collected', inr(collected), 'green'],
          ['Upcoming', inr(pending), 'amber'],
          ['Overdue', inr(overdue), 'red'],
        ].map(([label, value, tone]) => (
          <article key={label} className="rounded-2xl border border-line bg-card px-4 py-4">
            <div className="text-xs text-muted">{label}{month !== 'all' ? ` · ${formatMonth(month)}` : ''}</div>
            <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone === 'red' ? 'text-danger' : tone === 'amber' ? 'text-gold' : 'text-ink'}`}>{value}</div>
          </article>
        ))}
      </section>

      <div className="mb-4 flex flex-col gap-3">
        <Segmented
          label="Payment status"
          value={status}
          onChange={setStatus}
          options={['All', 'Paid', 'Pending', 'Overdue'].map((item) => ({ label: item, value: item }))}
        />
        <div className="grid gap-2 rounded-2xl border border-line bg-card p-3 lg:grid-cols-4">
          <TextInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Resident or reference" aria-label="Search payments" />
          <Select value={month} onChange={(event) => setMonth(event.target.value)} aria-label="Month">
            <option value="all">All months</option>
            {MONTHS.map((item) => <option key={item.key} value={item.key}>{formatMonth(item.key)}</option>)}
          </Select>
          <Select value={type} onChange={(event) => setType(event.target.value)} aria-label="Type">
            <option>All</option><option>Rent</option><option>Deposit</option><option>Fine</option>
          </Select>
          <Select value={propertyId} onChange={(event) => setPropertyId(event.target.value)} aria-label="Property">
            <option value="all">All properties</option>
            {store.properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
          </Select>
        </div>
      </div>

      {view.length === 0 ? (
        <EmptyState icon={Wallet} title="No transactions" body="This filter has nothing in the ledger." />
      ) : (
        <div className="scroll-thin overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="border-b border-line text-[11px] uppercase tracking-wide text-faint">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Resident</th>
                <th className="px-4 py-3 font-semibold">Property</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Method</th>
                <th className="px-4 py-3 font-semibold">Reference</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold"></th>
              </tr>
            </thead>
            <tbody>
              {view.map((payment) => {
                const tenant = store.tenants.find((item) => item.id === payment.tenantId)
                const property = store.properties.find((item) => item.id === payment.propertyId)
                return (
                  <tr key={payment.id} id={`payment-${payment.id}`} className={`border-b border-line last:border-0 ${focus === payment.id ? 'bg-brand-soft/60' : ''}`}>
                    <td className="px-4 py-3">{formatDate(payment.date)}</td>
                    <td className="px-4 py-3 font-semibold">{tenant?.name}</td>
                    <td className="px-4 py-3">{property?.name}</td>
                    <td className="px-4 py-3">{payment.type}</td>
                    <td className="px-4 py-3">{payment.method || '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs">{payment.reference || '—'}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{inr(payment.amount)}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(payment.status)}>{payment.status}</Badge></td>
                    <td className="px-4 py-3 text-right">
                      {payment.status !== 'Paid' ? (
                        <Button size="sm" variant="subtle" onClick={() => setRecording({ tenantId: payment.tenantId, type: payment.type, amount: String(payment.amount), month: payment.month, method: 'UPI', date: TODAY })}>
                          Mark paid
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between text-sm text-muted">
        <span>{filtered.length} transactions</span>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" disabled={safePage === 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
          <span className="tabular-nums">{safePage} / {pages}</span>
          <Button variant="secondary" size="sm" disabled={safePage === pages} onClick={() => setPage((value) => value + 1)}>Next</Button>
        </div>
      </div>

      <Modal
        open={Boolean(recording)}
        title="Record payment"
        subtitle="An open invoice for the same resident, month, and type is marked paid."
        onClose={() => setRecording(null)}
        footer={<><Button variant="secondary" onClick={() => setRecording(null)}>Cancel</Button><Button type="submit" form="payment-form">Save payment</Button></>}
      >
        {recording ? (
          <form
            id="payment-form"
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault()
              store.recordPayment(recording)
              setRecording(null)
            }}
          >
            <div className="sm:col-span-2">
              <Field label="Resident">
                <Select value={recording.tenantId} onChange={(event) => setRecording({ ...recording, tenantId: event.target.value })}>
                  {store.tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Type">
              <Select value={recording.type} onChange={(event) => setRecording({ ...recording, type: event.target.value })}>
                <option>Rent</option><option>Deposit</option><option>Fine</option>
              </Select>
            </Field>
            <Field label="Amount"><TextInput required type="number" min="1" value={recording.amount} onChange={(event) => setRecording({ ...recording, amount: event.target.value })} /></Field>
            <Field label="Month">
              <Select value={recording.month} onChange={(event) => setRecording({ ...recording, month: event.target.value })}>
                {MONTHS.map((item) => <option key={item.key} value={item.key}>{formatMonth(item.key)}</option>)}
              </Select>
            </Field>
            <Field label="Method">
              <Select value={recording.method} onChange={(event) => setRecording({ ...recording, method: event.target.value })}>
                <option>UPI</option><option>Bank transfer</option><option>Card</option><option>Cash</option>
              </Select>
            </Field>
          </form>
        ) : null}
      </Modal>
      <span className="sr-only">{monthTotals(summarySource).rate}</span>
    </div>
  )
}
