import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";

import { useAuth } from "../shared/auth";

const STUDENT_NAV = [
  { to: "/student", label: "My Stay Pass", end: true },
  { to: "/student/payments", label: "Rent & Receipts", end: false },
  { to: "/student/complaints", label: "Maintenance", end: false },
];

export function StudentLayout({ children }: { children?: ReactNode }) {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-[#F2F1EC] text-[#141513]">
      <header className="no-print mx-auto max-w-6xl px-4 pt-5 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#141513] text-xs font-extrabold text-white">
              PG
            </div>
            <div>
              <span className="font-display text-sm font-bold tracking-tight">PGPilot Vitals</span>
              <span className="ml-2 rounded-full border border-[#E3E1D8] bg-[#FAF9F6] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#686A63]">
                Resident
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 rounded-full border border-[#E3E1D8] bg-[#FAF9F6] px-3 py-1.5 text-xs sm:inline-flex">
              <span className="h-2 w-2 rounded-full bg-[#9FD13B]" />
              <span className="font-semibold">{user?.full_name}</span>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E3E1D8] bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-semibold text-[#686A63] transition hover:border-[#141513] hover:text-[#141513]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        <nav className="mt-5 flex gap-1.5 overflow-x-auto pb-2">
          {STUDENT_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition ${
                  isActive
                    ? "bg-[#141513] text-white"
                    : "text-[#686A63] hover:bg-[#FAF9F6] hover:text-[#141513]"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8">{children ?? <Outlet />}</main>
    </div>
  );
}
