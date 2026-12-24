export const TODAY = '2026-12-24'
export const CURRENT_MONTH = '2026-12'

export const MONTHS = Array.from({ length: 12 }, (_, index) => {
  const key = `2026-${String(index + 1).padStart(2, '0')}`
  const label = new Date(2026, index, 1).toLocaleDateString('en-IN', { month: 'short' })
  return { key, label }
})

export function cx(...parts) {
  return parts.filter(Boolean).join(' ')
}

export function inr(value) {
  const amount = Number(value) || 0
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount)
}

export function inrCompact(value) {
  const amount = Number(value) || 0
  const abs = Math.abs(amount)
  if (abs >= 10000000) return `₹${(amount / 10000000).toFixed(2)} Cr`
  if (abs >= 100000) return `₹${(amount / 100000).toFixed(2)} L`
  return inr(amount)
}

export function inrTick(value) {
  const amount = Number(value) || 0
  if (Math.abs(amount) >= 100000) return `${Math.round(amount / 100000)}L`
  if (Math.abs(amount) >= 1000) return `${Math.round(amount / 1000)}k`
  return `${Math.round(amount)}`
}

export function pct(ratio) {
  if (!Number.isFinite(ratio)) return '—'
  const value = ratio * 100
  const rounded = Math.round(value)
  return `${rounded}%`
}

export function formatDate(iso) {
  if (!iso) return '—'
  const [year, month, day] = iso.split('-').map(Number)
  if (!year || !month || !day) return iso
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatMonth(key) {
  const found = MONTHS.find((month) => month.key === key)
  if (!found) return key || '—'
  return `${found.label} 2026`
}

export function daysBetween(start, end) {
  if (!start || !end) return 0
  const [sy, sm, sd] = start.split('-').map(Number)
  const [ey, em, ed] = end.split('-').map(Number)
  const from = new Date(sy, sm - 1, sd)
  const to = new Date(ey, em - 1, ed)
  return Math.max(0, Math.round((to - from) / 86400000))
}

export function addDays(iso, days) {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + days)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function greeting(date = new Date()) {
  const hour = date.getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

export function initials(name = '') {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
}

export function downloadCsv(filename, rows) {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`)
        .join(','),
    )
    .join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function slugify(value) {
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}
