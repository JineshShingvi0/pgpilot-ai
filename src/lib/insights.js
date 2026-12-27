import { CURRENT_MONTH, MONTHS, TODAY, daysBetween, inr, pct } from './format'

export const CHART = {
  brand: '#1b6b54',
  ember: '#c0562a',
  gold: '#c4a15a',
  info: '#2a6d86',
  ink: '#24312b',
  grid: '#e7e0d4',
  soft: '#dceee7',
}

export const OCCUPANCY_HISTORY = [
  { key: '2026-01', label: 'Jan', rate: 0.71 },
  { key: '2026-02', label: 'Feb', rate: 0.73 },
  { key: '2026-03', label: 'Mar', rate: 0.76 },
  { key: '2026-04', label: 'Apr', rate: 0.75 },
  { key: '2026-05', label: 'May', rate: 0.79 },
  { key: '2026-06', label: 'Jun', rate: 0.81 },
  { key: '2026-07', label: 'Jul', rate: 0.8 },
  { key: '2026-08', label: 'Aug', rate: 0.83 },
  { key: '2026-09', label: 'Sep', rate: 0.82 },
  { key: '2026-10', label: 'Oct', rate: 0.85 },
  { key: '2026-11', label: 'Nov', rate: 0.84 },
]

export function sum(list, pick = (item) => item.amount) {
  return list.reduce((total, item) => total + (Number(pick(item)) || 0), 0)
}

export function bedStats(rooms, propertyId) {
  const source = propertyId ? rooms.filter((room) => room.propertyId === propertyId) : rooms
  const beds = source.flatMap((room) => room.beds)
  const occupied = beds.filter((bed) => bed.status === 'Occupied').length
  const vacant = beds.filter((bed) => bed.status === 'Vacant').length
  const maintenance = beds.filter((bed) => bed.status === 'Maintenance').length
  return {
    rooms: source.length,
    total: beds.length,
    occupied,
    vacant,
    maintenance,
    rate: beds.length ? occupied / beds.length : 0,
  }
}

export function rentRows(payments, month = CURRENT_MONTH) {
  return payments.filter((payment) => payment.type === 'Rent' && (!month || payment.month === month))
}

export function monthTotals(payments, month) {
  const rows = rentRows(payments, month)
  const billed = sum(rows)
  const collected = sum(rows.filter((row) => row.status === 'Paid'))
  const pending = sum(rows.filter((row) => row.status === 'Pending'))
  const overdue = sum(rows.filter((row) => row.status === 'Overdue'))
  return {
    billed,
    collected,
    pending,
    overdue,
    outstanding: pending + overdue,
    rate: billed ? collected / billed : 0,
  }
}

export function revenueSeries(payments) {
  return MONTHS.map((month) => {
    const totals = monthTotals(payments, month.key)
    return { ...month, ...totals }
  })
}

export function occupancySeries(rooms) {
  const live = bedStats(rooms).rate
  return [
    ...OCCUPANCY_HISTORY,
    { key: CURRENT_MONTH, label: 'Dec', rate: live },
  ]
}

export function sliceRange(rows, range) {
  const count = range === '3M' ? 3 : range === '6M' ? 6 : 12
  return rows.slice(-count)
}

export function rangeKeys(range) {
  return sliceRange(MONTHS, range).map((month) => month.key)
}

export function activeTenants(tenants) {
  return tenants.filter((tenant) => tenant.status !== 'Moved out')
}

export function collectionByProperty(payments, properties, months) {
  return properties
    .map((property) => {
      const rows = payments.filter(
        (payment) =>
          payment.propertyId === property.id &&
          payment.type === 'Rent' &&
          months.includes(payment.month),
      )
      const billed = sum(rows)
      const collected = sum(rows.filter((row) => row.status === 'Paid'))
      return {
        id: property.id,
        name: property.name,
        city: property.city,
        billed,
        collected,
        rate: billed ? collected / billed : 0,
      }
    })
    .filter((row) => row.billed > 0)
}

export function revenueByCity(payments, properties, months) {
  const cities = [...new Set(properties.map((property) => property.city))]
  return cities
    .map((city) => {
      const ids = new Set(properties.filter((property) => property.city === city).map((property) => property.id))
      const collected = sum(
        payments.filter(
          (payment) =>
            ids.has(payment.propertyId) &&
            payment.type === 'Rent' &&
            payment.status === 'Paid' &&
            months.includes(payment.month),
        ),
      )
      return { name: city, value: collected }
    })
    .filter((city) => city.value > 0)
}

export function complaintSeries(complaints) {
  return MONTHS.map((month) => {
    const opened = complaints.filter((item) => item.created.startsWith(month.key))
    const resolved = complaints.filter((item) => item.resolvedOn && item.resolvedOn.startsWith(month.key))
    return {
      ...month,
      opened: opened.length,
      resolved: resolved.length,
    }
  })
}

export function averageResolution(complaints, months) {
  const resolved = complaints.filter(
    (item) => item.status === 'Resolved' && item.resolvedOn && months.includes(item.resolvedOn.slice(0, 7)),
  )
  if (!resolved.length) return null
  const total = resolved.reduce((sumDays, item) => sumDays + daysBetween(item.created, item.resolvedOn), 0)
  return total / resolved.length
}

export function vacancyLoss(rooms) {
  return rooms.reduce((total, room) => {
    const vacant = room.beds.filter((bed) => bed.status === 'Vacant').length
    return total + vacant * room.rent
  }, 0)
}

export function buildAlerts({ payments, complaints, tenants, rooms, properties }) {
  const propertyName = (id) => properties.find((property) => property.id === id)?.name || 'Property'
  const alerts = []

  payments
    .filter((payment) => payment.type === 'Rent' && payment.month === CURRENT_MONTH && payment.status !== 'Paid')
    .forEach((payment) => {
      const tenant = tenants.find((item) => item.id === payment.tenantId)
      const overdue = payment.status === 'Overdue'
      alerts.push({
        id: `pay-${payment.id}`,
        kind: 'rent',
        severity: overdue ? 'high' : 'medium',
        title: overdue ? `Overdue rent · ${tenant?.name || 'Tenant'}` : `Rent due · ${tenant?.name || 'Tenant'}`,
        detail: `${inr(payment.amount)} · due ${payment.date.split('-').reverse().join('/')} · ${propertyName(payment.propertyId)}`,
        href: `/payments?focus=${payment.id}`,
        action: overdue ? 'Collect' : 'Review',
      })
    })

  complaints
    .filter((item) => item.status !== 'Resolved')
    .forEach((item) => {
      const tenant = tenants.find((person) => person.id === item.tenantId)
      alerts.push({
        id: `cmp-${item.id}`,
        kind: 'complaint',
        severity: item.priority === 'High' ? 'high' : item.priority === 'Medium' ? 'medium' : 'low',
        title: item.title,
        detail: `${item.priority} · ${item.status} · ${tenant?.name || 'Resident'} · ${propertyName(item.propertyId)}`,
        href: `/complaints?focus=${item.id}`,
        action: 'Open',
      })
    })

  tenants
    .filter((tenant) => tenant.status === 'Notice')
    .forEach((tenant) => {
      alerts.push({
        id: `notice-${tenant.id}`,
        kind: 'lease',
        severity: 'medium',
        title: `Notice period · ${tenant.name}`,
        detail: `${propertyName(tenant.propertyId)} · plan the move-out and deposit`,
        href: `/tenants?tenant=${tenant.id}`,
        action: 'Review',
      })
    })

  properties
    .filter((property) => property.status !== 'Maintenance')
    .forEach((property) => {
      const stats = bedStats(rooms, property.id)
      if (stats.vacant > 0) {
        alerts.push({
          id: `vacant-${property.id}`,
          kind: 'vacancy',
          severity: 'low',
          title: `${stats.vacant} vacant ${stats.vacant === 1 ? 'bed' : 'beds'} · ${property.name}`,
          detail: `${property.area}, ${property.city} · ${pct(stats.rate)} occupied`,
          href: `/rooms?property=${property.id}&status=Vacant`,
          action: 'Allocate',
        })
      }
    })

  const rank = { high: 0, medium: 1, low: 2 }
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity] || a.title.localeCompare(b.title))
}

export function portfolioPulse(state) {
  const stats = bedStats(state.rooms)
  const current = monthTotals(state.payments, CURRENT_MONTH)
  const previous = monthTotals(state.payments, '2026-11')
  const openComplaints = state.complaints.filter((item) => item.status !== 'Resolved')
  const residents = activeTenants(state.tenants)
  return {
    stats,
    current,
    previous,
    openComplaints,
    residents,
    deposits: sum(
      state.payments.filter((payment) => payment.type === 'Deposit' && payment.status === 'Paid'),
    ),
    today: TODAY,
  }
}
