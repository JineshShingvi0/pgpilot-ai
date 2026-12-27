import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Bell, Menu, Search, X } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { CommandPalette } from './CommandPalette'
import { useStore } from '../context/Store'
import { cx } from '../lib/format'
import { Link } from 'react-router-dom'

function Topbar({ collapsed, onMenu, onSearch }) {
  const { alerts } = useStore()
  const [open, setOpen] = useState(false)
  const preview = alerts.slice(0, 5)

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-canvas/85 px-4 backdrop-blur-md sm:px-6">
      <button
        type="button"
        className="grid size-10 place-items-center rounded-xl border border-line bg-card text-ink lg:hidden"
        onClick={onMenu}
        aria-label="Open navigation"
      >
        <Menu className="size-4" />
      </button>
      <button
        type="button"
        onClick={onSearch}
        className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-card px-3 text-left text-sm text-faint sm:max-w-md"
      >
        <Search className="size-4" />
        <span className="truncate">Search properties, residents, rooms</span>
        <span className="ml-auto hidden rounded-md border border-line px-1.5 py-0.5 text-[10px] font-semibold text-muted sm:inline">
          Ctrl K
        </span>
      </button>
      <div className="relative ml-auto">
        <button
          type="button"
          className="relative grid size-10 place-items-center rounded-xl border border-line bg-card"
          onClick={() => setOpen((value) => !value)}
          aria-label={`Notifications, ${alerts.length} open`}
        >
          <Bell className="size-4" />
          {alerts.length > 0 ? (
            <span className="absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full bg-ember px-1 text-[10px] font-bold text-white">
              {alerts.length > 9 ? '9+' : alerts.length}
            </span>
          ) : null}
        </button>
        {open ? (
          <div className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <span className="text-sm font-semibold">Needs attention</span>
              <button className="text-faint" onClick={() => setOpen(false)} aria-label="Close notifications">
                <X className="size-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto">
              {preview.length === 0 ? (
                <div className="px-4 py-6 text-sm text-muted">You’re caught up.</div>
              ) : (
                preview.map((alert) => (
                  <Link
                    key={alert.id}
                    to={alert.href}
                    onClick={() => setOpen(false)}
                    className="block border-b border-line px-4 py-3 last:border-0 hover:bg-[#faf7f2]"
                  >
                    <div className="text-sm font-semibold">{alert.title}</div>
                    <div className="mt-0.5 text-xs leading-5 text-muted">{alert.detail}</div>
                  </Link>
                ))
              )}
            </div>
            <Link to="/actions" onClick={() => setOpen(false)} className="block border-t border-line px-4 py-3 text-center text-sm font-semibold text-brand">
              Open Action Centre
            </Link>
          </div>
        ) : null}
      </div>
      <div className={cx('hidden items-center gap-2 sm:flex', collapsed && '')}>
        <span className="grid size-10 place-items-center rounded-full bg-[#1b6b54] text-xs font-semibold text-white">AS</span>
      </div>
    </header>
  )
}

function Toasts() {
  const { toasts, dismissToast } = useStore()
  if (!toasts.length) return null
  return (
    <div className="fixed bottom-4 right-4 z-[80] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cx(
            'overlay-enter rounded-2xl border px-4 py-3 shadow-lg',
            toast.tone === 'danger' ? 'border-danger/20 bg-danger-soft text-danger' : 'border-line bg-card text-ink',
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-semibold">{toast.title}</div>
              {toast.detail ? <div className="mt-0.5 text-xs leading-5 text-muted">{toast.detail}</div> : null}
            </div>
            <button onClick={() => dismissToast(toast.id)} aria-label="Dismiss notification" className="text-faint">
              <X className="size-4" />
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

export function Shell({ children }) {
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [palette, setPalette] = useState(false)

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPalette(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:rounded-xl focus:bg-card focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      {mobileOpen ? (
        <button className="fixed inset-0 z-40 bg-[#101614]/45 lg:hidden" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />
      ) : null}
      <Sidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onNavigate={() => setMobileOpen(false)}
        onToggleCollapse={() => setCollapsed((value) => !value)}
      />
      <div className={cx('transition-[padding] duration-200', collapsed ? 'lg:pl-[84px]' : 'lg:pl-[260px]')}>
        <Topbar collapsed={collapsed} onMenu={() => setMobileOpen(true)} onSearch={() => setPalette(true)} />
        <main id="main" className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div key={location.pathname} className="page-enter mx-auto max-w-[1360px]">
            {children}
          </div>
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <Toasts />
    </div>
  )
}
