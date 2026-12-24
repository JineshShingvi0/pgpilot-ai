import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  BarChart,
} from 'recharts'
import { CHART } from '../lib/insights'
import { inr, inrTick, pct } from '../lib/format'

function Tip({ active, payload, label, money = false, percent = false }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-line bg-card px-3 py-2 shadow-lg">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</div>
      {payload.map((item) => (
        <div key={item.dataKey} className="mt-1 flex items-center justify-between gap-4 text-sm">
          <span className="text-muted">{item.name}</span>
          <span className="font-semibold tabular-nums" style={{ color: item.color }}>
            {percent ? pct(item.value) : money ? inr(item.value) : item.value}
          </span>
        </div>
      ))}
    </div>
  )
}

const axis = { fontSize: 12, fill: '#66706a', fontFamily: 'Plus Jakarta Sans' }

export function RevenueChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <ComposedChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={inrTick} tick={axis} axisLine={false} tickLine={false} width={44} />
        <Tooltip content={<Tip money />} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="billed" name="Billed" fill="#e7d3bf" radius={[6, 6, 0, 0]} barSize={18} />
        <Area dataKey="collected" name="Collected" type="monotone" stroke={CHART.brand} fill={CHART.brand} fillOpacity={0.16} strokeWidth={2.4} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function OccupancyChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={(value) => `${Math.round(value * 100)}%`} tick={axis} axisLine={false} tickLine={false} width={44} domain={[0.6, 1]} />
        <Tooltip content={<Tip percent />} />
        <Line dataKey="rate" name="Occupancy" type="monotone" stroke={CHART.info} strokeWidth={2.6} dot={{ r: 3, fill: CHART.info }} />
      </LineChart>
    </ResponsiveContainer>
  )
}

export function PropertyCollectionChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(220, data.length * 42)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
        <CartesianGrid stroke={CHART.grid} horizontal={false} />
        <XAxis type="number" tickFormatter={inrTick} tick={axis} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" tick={axis} axisLine={false} tickLine={false} width={108} />
        <Tooltip content={<Tip money />} />
        <Bar dataKey="collected" name="Collected" fill={CHART.brand} radius={[0, 6, 6, 0]} barSize={14} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function ComplaintsChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} width={32} />
        <Tooltip content={<Tip />} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="opened" name="Opened" fill={CHART.ember} radius={[5, 5, 0, 0]} barSize={12} />
        <Bar dataKey="resolved" name="Resolved" fill={CHART.brand} radius={[5, 5, 0, 0]} barSize={12} />
      </BarChart>
    </ResponsiveContainer>
  )
}

const CITY_COLORS = [CHART.brand, CHART.info, CHART.gold, CHART.ember, CHART.ink]

export function CityMixChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} paddingAngle={3} stroke="none">
          {data.map((entry, index) => (
            <Cell key={entry.name} fill={CITY_COLORS[index % CITY_COLORS.length]} />
          ))}
        </Pie>
        <Tooltip content={<Tip money />} />
      </PieChart>
    </ResponsiveContainer>
  )
}
