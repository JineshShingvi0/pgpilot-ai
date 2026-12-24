import type { ReactNode } from "react";
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Building2,
  CalendarCheck,
  FileSpreadsheet,
  IndianRupee,
  LogOut,
  Sparkles,
  Wrench,
} from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";

import { useAuth } from "../shared/auth";

const OWNER_NAV = [
  { to: "/owner", label: "Overview", icon: BarChart3, end: true },
  { to: "/owner/inventory", label: "Properties & Beds", icon: Building2, end: false },
  { to: "/owner/tenancies", label: "Move-In / Out", icon: CalendarCheck, end: false },
  { to: "/owner/payments", label: "Rent & Payments", icon: IndianRupee, end: false },
  { to: "/owner/complaints", label: "Complaints", icon: Wrench, end: false },
  { to: "/owner/ai", label: "AI Copilot", icon: Bot, end: false },
  { to: "/owner/alerts", label: "Risk Centre", icon: AlertTriangle, end: false },
  { to: "/owner/reports", label: "Weekly Reports", icon: FileSpreadsheet, end: false },
];

export function OwnerLayout({ children }: { children?: ReactNode }) {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-[#F6F3EC] text-[#171A18] lg:flex">
      {/* Left Architectural Command Rail */}
      <aside className="no-print flex flex-col justify-between bg-[#14211D] text-[#F6F3EC] lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0">
        <div>
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 lg:py-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#C85A32] text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="font-display text-base font-bold leading-none">
                  PGPilot <span className="text-[#E37C54]">AI</span>
                </p>
                <p className="mt-0.5 text-[11px] text-[#98A69F]">Owner Command</p>
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg border border-white/15 p-1.5 text-[#CBD3CE] hover:bg-white/10 lg:hidden"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>

          <nav className="flex gap-1 overflow-x-auto px-3 py-3 lg:flex-col lg:gap-1 lg:px-3 lg:py-4">
            {OWNER_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `inline-flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-[#C85A32] text-white shadow-sm"
                        : "text-[#B8C4BD] hover:bg-white/10 hover:text-white"
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="hidden border-t border-white/10 p-4 lg:block">
          <div className="rounded-2xl bg-white/[0.05] p-3">
            <p className="truncate text-xs font-semibold text-white">{user?.full_name}</p>
            <p className="truncate text-[11px] text-[#98A69F]">{user?.email}</p>
            <button
              type="button"
              onClick={logout}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#F6F3EC] transition hover:bg-white/15"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Editorial Workspace */}
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-8">
        <div className="mx-auto max-w-6xl">{children ?? <Outlet />}</div>
      </main>
    </div>
  );
}
