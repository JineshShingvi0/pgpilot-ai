import type { ReactNode } from "react";
import { CreditCard, Home, LogOut, Sparkles, Wrench } from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";

import { useAuth } from "../shared/auth";

const STUDENT_NAV = [
  { to: "/student", label: "My Stay Pass", icon: Home, end: true },
  { to: "/student/payments", label: "Rent & Receipts", icon: CreditCard, end: false },
  { to: "/student/complaints", label: "Maintenance", icon: Wrench, end: false },
];

export function StudentLayout({ children }: { children?: ReactNode }) {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-[#F6F3EC] text-[#171A18]">
      {/* Distinctive Warm Editorial Header Dock */}
      <header className="no-print sticky top-0 z-30 border-b border-[#E4DDD0] bg-[#18202C] text-[#F6F3EC]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#C85A32] text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <p className="font-display text-base font-bold leading-none">
                PGPilot <span className="text-[#E37C54]">Living</span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#9BA7B6]">Resident Portal</p>
            </div>
          </div>

          <nav className="hidden items-center gap-1.5 md:flex">
            {STUDENT_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      isActive
                        ? "bg-[#C85A32] text-white"
                        : "text-[#CBD3DD] hover:bg-white/10 hover:text-white"
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-white">{user?.full_name}</p>
              <p className="text-[11px] text-[#9BA7B6]">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#F6F3EC] transition hover:bg-white/15"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Mobile Bottom-Style Strip */}
        <div className="flex border-t border-white/10 px-2 py-1.5 md:hidden">
          {STUDENT_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold ${
                    isActive ? "bg-[#C85A32] text-white" : "text-[#CBD3DD]"
                  }`
                }
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6">{children ?? <Outlet />}</main>
    </div>
  );
}
