import { NavLink } from 'react-router-dom'
import {
  BedDouble,
  Bell,
  Building2,
  ChartNoAxesCombined,
  LayoutDashboard,
  MessageSquareWarning,
  PanelLeft,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react'
import { cx } from '../lib/format'
import { useStore } from '../context/Store'

const groups = [
  {
    label: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/actions', label: 'Action Centre', icon: Bell, badge: 'alerts' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/properties', label: 'Properties', icon: Building2 },
      { to: '/rooms', label: 'Rooms & Beds', icon: BedDouble },
      { to: '/tenants', label: 'Tenants', icon: Users },
      { to: '/complaints', label: 'Complaints', icon: MessageSquareWarning, badge: 'complaints' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { to: '/payments', label: 'Payments', icon: Wallet },
      { to: '/analytics', label: 'Analytics', icon: ChartNoAxesCombined },
    ],
  },
  {
    label: 'Intelligence',
    items: [{ to: '/copilot', label: 'AI Copilot', icon: Sparkles }],
  },
]

function Mark() {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#3aaa86] to-[#145442] text-white shadow-sm">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
        <path d="M3 8.2 9 3.2l6 5V15a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.2Z" stroke="currentColor" strokeWidth="1.6" />
        <path d="M7 16v-4.2h4V16" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    </span>
  )
}

export function Sidebar({ collapsed, mobileOpen, onNavigate, onToggleCollapse }) {
  const { alerts, complaints } = useStore()
  const counts = {
    alerts: alerts.length,
    complaints: complaints.filter((item) => item.status !== 'Resolved').length,
  }

  return (
    <aside
      className={cx(
        'fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col bg-sidebar text-white transition-all duration-200',
        collapsed ? 'lg:w-[84px]' : 'lg:w-[260px]',
        mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
      )}
    >
      <div className={cx('flex h-16 items-center px-4', collapsed ? 'lg:justify-center lg:px-3' : 'gap-2.5')}>
        <Mark />
        <span className={cx(collapsed && 'lg:hidden')}>
          <span className="block text-[15px] font-semibold leading-none tracking-tight">PGPilot</span>
          <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">AI</span>
        </span>
      </div>

      <nav className="scroll-thin flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {groups.map((group) => (
          <div key={group.label}>
            <div className={cx('px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/35', collapsed && 'lg:hidden')}>
              {group.label}
            </div>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon
                const count = item.badge ? counts[item.badge] : 0
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={item.label}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cx(
                        'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition',
                        collapsed && 'lg:justify-center lg:px-0',
                        isActive ? 'bg-white/10 text-white' : 'text-white/65 hover:bg-white/6 hover:text-white',
                      )
                    }
                  >
                    <Icon className="size-[18px] shrink-0" />
                    <span className={cx('flex-1 truncate', collapsed && 'lg:hidden')}>{item.label}</span>
                    {count > 0 ? (
                      <span className={cx('rounded-full bg-white/12 px-1.5 py-0.5 text-[10px] font-semibold text-white', collapsed && 'lg:hidden')}>
                        {count}
                      </span>
                    ) : null}
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/8 p-3">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="mb-2 hidden w-full items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium text-white/55 hover:bg-white/6 hover:text-white lg:flex"
        >
          <PanelLeft className="size-4" />
          <span className={cx(collapsed && 'lg:hidden')}>{collapsed ? 'Expand' : 'Collapse'}</span>
        </button>
        <div className={cx('flex items-center gap-3 rounded-2xl bg-white/6 px-3 py-3', collapsed && 'lg:justify-center lg:px-0')}>
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#245c4c] text-xs font-semibold">AS</span>
          <span className={cx('min-w-0', collapsed && 'lg:hidden')}>
            <span className="block truncate text-sm font-semibold">Aarav Shah</span>
            <span className="block truncate text-[11px] text-white/45">Owner · sample portfolio</span>
          </span>
        </div>
      </div>
    </aside>
  )
}
