import { Link } from 'react-router-dom'
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts'
import { ArrowDownRight, ArrowUpRight, BedDouble, IndianRupee, MessageSquareWarning, TriangleAlert } from 'lucide-react'
import { useStore } from '../context/Store'
import { RevenueChart } from '../components/Charts'
import { Badge, statusTone } from '../components/ui'
import { useTitle } from '../lib/useTitle'
import { formatDate, greeting, inr, pct } from '../lib/format'
import { bedStats, portfolioPulse, revenueSeries } from '../lib/insights'

export default function Dashboard() {
  useTitle('Dashboard')
  const store = useStore()
  const pulse = portfolioPulse(store)
  const series = revenueSeries(store.payments).slice(-6)
  const delta = pulse.previous.collected
    ? (pulse.current.collected - pulse.previous.collected) / pulse.previous.collected
    : 0
  const up = delta >= 0
  const slices = [
    { name: 'Collected', value: pulse.current.collected, color: '#1b6b54' },
    { name: 'Upcoming', value: pulse.current.pending, color: '#c4a15a' },
    { name: 'Overdue', value: pulse.current.overdue, color: '#c0562a' },
  ].filter((slice) => slice.value > 0)

  const dues = store.payments
    .filter((payment) => payment.type === 'Rent' && payment.month === '2026-12' && payment.status !== 'Paid')
    .sort((a, b) => (a.status === 'Overdue' ? -1 : 1) - (b.status === 'Overdue' ? -1 : 1))
    .slice(0, 5)

  const recentComplaints = [...store.complaints]
    .filter((item) => item.status !== 'Resolved')
    .sort((a, b) => b.created.localeCompare(a.created))
    .slice(0, 4)

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-[#14211c] px-6 py-6 text-white sm:px-7">
        <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-[#2f9a78]/25 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-white/50">Thursday, 24 December 2026</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              {greeting()}, Aarav
            </h1>
            <p className="mt-2 text-sm leading-6 text-white/70">
              {store.properties.length} properties · {pulse.residents.length} residents · December rent is {pct(pulse.current.rate)} collected.
            </p>
            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between text-xs text-white/60">
                <span>Collected {inr(pulse.current.collected)}</span>
                <span>Billed {inr(pulse.current.billed)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-[#8fd1b8]" style={{ width: `${Math.min(100, pulse.current.rate * 100)}%` }} />
              </div>
            </div>
          </div>
          <div className="grid w-full max-w-sm grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white/8 px-4 py-4">
              <div className="text-xs text-white/55">Occupancy</div>
              <div className="mt-2 text-3xl font-semibold tabular-nums">{pct(pulse.stats.rate)}</div>
              <div className="mt-1 text-xs text-white/55">
                {pulse.stats.occupied} of {pulse.stats.total} beds
              </div>
            </div>
            <div className="rounded-2xl bg-white/8 px-4 py-4">
              <div className="text-xs text-white/55">Needs attention</div>
              <div className="mt-2 text-3xl font-semibold tabular-nums">{store.alerts.length}</div>
              <Link to="/actions" className="mt-1 inline-block text-xs font-semibold text-[#b7e6d4]">
                Open Action Centre
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-line bg-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] text-muted">Occupancy</span>
            <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand"><BedDouble className="size-4" /></span>
          </div>
          <div className="mt-4 text-[28px] font-semibold tabular-nums">{pct(pulse.stats.rate)}</div>
          <p className="mt-1 text-[12.5px] text-muted">{pulse.stats.vacant} vacant · {pulse.stats.maintenance} in maintenance</p>
        </article>
        <article className="rounded-2xl border border-line bg-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] text-muted">Collected in December</span>
            <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand"><IndianRupee className="size-4" /></span>
          </div>
          <div className="mt-4 text-[28px] font-semibold tabular-nums">{inr(pulse.current.collected)}</div>
          <p className={`mt-1 inline-flex items-center gap-1 text-[12.5px] ${up ? 'text-brand' : 'text-ember'}`}>
            {up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
            {pct(Math.abs(delta))} versus November
          </p>
        </article>
        <article className="rounded-2xl border border-line bg-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] text-muted">Pending rent</span>
            <span className="grid size-9 place-items-center rounded-xl bg-gold-soft text-gold"><TriangleAlert className="size-4" /></span>
          </div>
          <div className="mt-4 text-[28px] font-semibold tabular-nums">{inr(pulse.current.outstanding)}</div>
          <p className="mt-1 text-[12.5px] text-muted">{inr(pulse.current.overdue)} of this is overdue</p>
        </article>
        <article className="rounded-2xl border border-line bg-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] text-muted">Open complaints</span>
            <span className="grid size-9 place-items-center rounded-xl bg-ember-soft text-ember"><MessageSquareWarning className="size-4" /></span>
          </div>
          <div className="mt-4 text-[28px] font-semibold tabular-nums">{pulse.openComplaints.length}</div>
          <p className="mt-1 text-[12.5px] text-muted">
            {pulse.openComplaints.filter((item) => item.priority === 'High').length} high priority
          </p>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-5">
        <article className="rounded-2xl border border-line bg-card p-5 xl:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">Rent, July to December</h2>
              <p className="text-sm text-muted">Collected against the amount billed each month.</p>
            </div>
            <Link to="/analytics" className="text-sm font-semibold text-brand">View reports</Link>
          </div>
          <RevenueChart data={series} />
        </article>
        <article className="rounded-2xl border border-line bg-card p-5 xl:col-span-2">
          <h2 className="text-base font-semibold">December collection</h2>
          <p className="text-sm text-muted">How this month’s rent book splits.</p>
          <div className="relative mt-2 h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={slices} dataKey="value" innerRadius={62} outerRadius={84} paddingAngle={3} stroke="none">
                  {slices.map((slice) => (
                    <Cell key={slice.name} fill={slice.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="text-center">
                <div className="text-2xl font-semibold tabular-nums">{pct(pulse.current.rate)}</div>
                <div className="text-[11px] text-muted">collected</div>
              </div>
            </div>
          </div>
          <ul className="space-y-2">
            {[
              ['Collected', pulse.current.collected, '#1b6b54'],
              ['Upcoming', pulse.current.pending, '#c4a15a'],
              ['Overdue', pulse.current.overdue, '#c0562a'],
            ].map(([label, value, color]) => (
              <li key={label} className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-2 text-muted">
                  <span className="size-2.5 rounded-full" style={{ background: color }} />
                  {label}
                </span>
                <span className="font-semibold tabular-nums">{inr(value)}</span>
              </li>
            ))}
          </ul>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <article className="rounded-2xl border border-line bg-card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold">Occupancy by property</h2>
            <Link to="/properties" className="text-sm font-semibold text-brand">Manage</Link>
          </div>
          <ul className="space-y-4">
            {store.properties.map((property) => {
              const stats = bedStats(store.rooms, property.id)
              return (
                <li key={property.id}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                    <span className="truncate font-medium">{property.name}</span>
                    <span className="tabular-nums text-muted">{stats.occupied}/{stats.total}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#efeae2]">
                    <div className="h-full rounded-full" style={{ width: `${stats.rate * 100}%`, background: property.accent }} />
                  </div>
                </li>
              )
            })}
          </ul>
        </article>

        <article className="rounded-2xl border border-line bg-card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold">Rent still open</h2>
            <Link to="/payments" className="text-sm font-semibold text-brand">Payments</Link>
          </div>
          <ul className="divide-y divide-line">
            {dues.map((payment) => {
              const tenant = store.tenants.find((item) => item.id === payment.tenantId)
              return (
                <li key={payment.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{tenant?.name}</div>
                    <div className="text-xs text-muted">Due {formatDate(payment.date)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold tabular-nums">{inr(payment.amount)}</div>
                    <Badge tone={statusTone(payment.status)}>{payment.status}</Badge>
                  </div>
                </li>
              )
            })}
          </ul>
        </article>

        <article className="rounded-2xl border border-line bg-card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold">Open complaints</h2>
            <Link to="/complaints" className="text-sm font-semibold text-brand">Board</Link>
          </div>
          <ul className="space-y-3">
            {recentComplaints.map((item) => (
              <li key={item.id} className="rounded-xl border border-line px-3 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm font-semibold leading-5">{item.title}</div>
                  <Badge tone={item.priority === 'High' ? 'red' : item.priority === 'Medium' ? 'amber' : 'blue'}>{item.priority}</Badge>
                </div>
                <div className="mt-1 text-xs text-muted">{item.status} · {formatDate(item.created)}</div>
              </li>
            ))}
          </ul>
        </article>
      </section>
    </div>
  )
}
