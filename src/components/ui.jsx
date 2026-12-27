import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, X } from 'lucide-react'
import { cx, initials } from '../lib/format'

export const inputClass =
  'w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink outline-none transition placeholder:text-faint focus:border-brand focus:ring-4 focus:ring-brand/10'

const buttonStyles = {
  primary: 'bg-brand text-white shadow-sm hover:bg-brand-dark',
  secondary: 'border border-line bg-card text-ink hover:bg-[#faf7f2]',
  ghost: 'text-muted hover:bg-black/5 hover:text-ink',
  danger: 'bg-danger text-white hover:bg-[#962828]',
  subtle: 'bg-brand-soft text-brand-dark hover:bg-[#d9eee6]',
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  children,
  ...props
}) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[0.99] disabled:opacity-50',
        size === 'sm' ? 'h-9 px-3 text-[13px]' : 'h-10 px-3.5 text-sm',
        buttonStyles[variant],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

const tones = {
  green: 'bg-brand-soft text-brand-dark',
  amber: 'bg-gold-soft text-gold',
  red: 'bg-danger-soft text-danger',
  blue: 'bg-info-soft text-info',
  slate: 'bg-[#eeeae3] text-[#4d5852]',
  ember: 'bg-ember-soft text-ember',
}

export function Badge({ tone = 'slate', children, className }) {
  return (
    <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold', tones[tone], className)}>
      {children}
    </span>
  )
}

export function statusTone(status) {
  if (['Active', 'Paid', 'Resolved', 'Verified', 'Occupied'].includes(status)) return 'green'
  if (['Pending', 'Notice', 'In progress', 'Onboarding', 'Maintenance'].includes(status)) return 'amber'
  if (['Overdue', 'High', 'Open'].includes(status)) return 'red'
  if (['Vacant', 'Low'].includes(status)) return 'blue'
  return 'slate'
}

export function Avatar({ name, color = '#1b6b54', size = 'md' }) {
  const dimension = size === 'lg' ? 'size-14 text-lg' : size === 'sm' ? 'size-8 text-[11px]' : 'size-10 text-sm'
  return (
    <span
      className={cx('grid shrink-0 place-items-center rounded-full font-semibold text-white', dimension)}
      style={{ background: color }}
      aria-hidden
    >
      {initials(name)}
    </span>
  )
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">{eyebrow}</div>
        ) : null}
        <h1 className="mt-1 text-[28px] font-semibold tracking-tight text-ink sm:text-[32px]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12.5px] font-semibold text-ink">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  )
}

export function TextInput({ className, ...props }) {
  return <input className={cx(inputClass, className)} {...props} />
}

export function TextArea({ className, ...props }) {
  return <textarea className={cx(inputClass, 'min-h-24 resize-y', className)} {...props} />
}

export function Select({ className, children, ...props }) {
  return (
    <div className="relative">
      <select className={cx(inputClass, 'appearance-none pr-9', className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
    </div>
  )
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="inline-flex rounded-xl bg-[#ebe4d8] p-1" role="tablist" aria-label={label}>
      {options.map((option) => {
        const active = value === option.value
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={cx(
              'rounded-lg px-3 py-1.5 text-[13px] font-semibold transition',
              active ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, body, action }) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-line bg-card/70 px-6 py-14 text-center">
      {Icon ? (
        <span className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand">
          <Icon className="size-5" />
        </span>
      ) : null}
      <h3 className="mt-4 text-base font-semibold">{title}</h3>
      {body ? <p className="mt-1 max-w-sm text-sm leading-6 text-muted">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function StatCard({ label, value, detail, icon: Icon, tone = 'green' }) {
  const iconTone = {
    green: 'bg-brand-soft text-brand',
    amber: 'bg-gold-soft text-gold',
    red: 'bg-danger-soft text-danger',
    blue: 'bg-info-soft text-info',
  }[tone]
  return (
    <article className="rounded-2xl border border-line bg-card p-5 shadow-[0_1px_2px_rgba(22,28,25,0.04)]">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-muted">{label}</span>
        <span className={cx('grid size-9 place-items-center rounded-xl', iconTone)}>
          <Icon className="size-4" />
        </span>
      </div>
      <div className="mt-4 text-[28px] font-semibold tracking-tight tabular-nums">{value}</div>
      {detail ? <div className="mt-1.5 text-[12.5px] text-muted">{detail}</div> : null}
    </article>
  )
}

function useEscape(open, onClose) {
  useEffect(() => {
    if (!open) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])
}

export function Modal({ open, title, subtitle, onClose, children, footer, wide = false }) {
  useEscape(open, onClose)
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-end p-0 sm:place-items-center sm:p-6">
      <button className="absolute inset-0 bg-[#101614]/45" aria-label="Close dialog" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          'overlay-enter relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-line bg-card shadow-2xl sm:rounded-3xl',
          wide ? 'max-w-2xl' : 'max-w-lg',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-sm text-muted">{subtitle}</p> : null}
          </div>
          <button className="grid size-8 place-items-center rounded-lg text-muted hover:bg-black/5" onClick={onClose} aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="scroll-thin overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-line px-5 py-4">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  )
}

export function Drawer({ open, title, subtitle, onClose, children, footer }) {
  useEscape(open, onClose)
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[60]">
      <button className="absolute inset-0 bg-[#101614]/40" aria-label="Close panel" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="overlay-enter absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-line bg-card shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold tracking-tight">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-sm text-muted">{subtitle}</p> : null}
          </div>
          <button className="grid size-8 place-items-center rounded-lg text-muted hover:bg-black/5" onClick={onClose} aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-4">{footer}</div> : null}
      </aside>
    </div>,
    document.body,
  )
}

