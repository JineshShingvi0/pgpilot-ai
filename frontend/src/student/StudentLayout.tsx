import { useEffect, useState, type ReactNode } from "react";
import { CreditCard, Home, Laptop, LogOut, Search, ShieldCheck, Wrench } from "lucide-react";
import { Link, NavLink, Outlet } from "react-router-dom";

import { CommandPalette } from "../shared/CommandPalette";
import { SecurityDevicesDrawer } from "../shared/SecurityDevicesDrawer";
import { useAuth } from "../shared/auth";

const STUDENT_NAV = [
  { to: "/student", label: "My Stay Pass", end: true, icon: Home },
  { to: "/student/discover", label: "Find a PG", end: false, icon: Search },
  { to: "/student/payments", label: "Rent & Receipts", end: false, icon: CreditCard },
  { to: "/student/complaints", label: "Maintenance", end: false, icon: Wrench },
];

export function StudentLayout({ children }: { children?: ReactNode }) {
  const { user, logout } = useAuth();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [devicesOpen, setDevicesOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div className="obsidian-grid-bg min-h-screen bg-[#090A0E] text-[#F4F5F7]">
      <header className="no-print border-b border-white/[0.08] bg-[#0C0E14]/90 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 py-4 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2BE39B] text-xs font-extrabold text-[#090A0E]">
                PG
              </div>
              <div>
                <span className="font-display text-sm font-bold tracking-tight text-[#F4F5F7]">
                  PGPilot AI
                </span>
                <span className="ml-2 rounded-full border border-[#8B7CFF]/35 bg-[#8B7CFF]/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#C8C0FF]">
                  Resident Portal
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                aria-label="Open quick search"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#11131A] px-3 py-1.5 text-xs font-semibold text-[#8A909E] transition hover:border-white/20 hover:text-[#F4F5F7]"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Search</span>
                <kbd className="hidden rounded border border-white/[0.1] bg-[#171A23] px-1.5 py-0.5 font-mono text-[10px] sm:inline">
                  Ctrl+K
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => setDevicesOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#11131A] px-3 py-1.5 text-xs font-semibold text-[#8A909E] transition hover:border-[#2BE39B]/40 hover:text-[#F4F5F7]"
              >
                <Laptop className="h-3.5 w-3.5 text-[#2BE39B]" />
                <span>Devices</span>
              </button>
              {user?.is_admin && (
                <Link
                  to="/admin"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#F7C547]/40 bg-[#F7C547]/15 px-3.5 py-1.5 text-xs font-bold text-[#F7C547] transition hover:bg-[#F7C547]/25"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Founder Admin</span>
                </Link>
              )}
              <div className="hidden items-center gap-2 rounded-full border border-white/[0.08] bg-[#11131A] px-3.5 py-1.5 text-xs sm:inline-flex">
                <span className="h-2 w-2 rounded-full bg-[#2BE39B]" />
                <span className="font-semibold text-[#F4F5F7]">{user?.full_name}</span>
              </div>
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#11131A] px-3.5 py-1.5 text-xs font-semibold text-[#8A909E] transition hover:border-white/20 hover:text-[#F4F5F7]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          <nav className="mt-4 flex gap-2 overflow-x-auto pb-1">
            {STUDENT_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                      isActive
                        ? "bg-[#2BE39B] text-[#090A0E]"
                        : "border border-white/[0.08] bg-[#11131A] text-[#8A909E] hover:text-[#F4F5F7]"
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8">{children ?? <Outlet />}</main>

      <CommandPalette
        role="student"
        isAdmin={Boolean(user?.is_admin)}
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
      />
      <SecurityDevicesDrawer open={devicesOpen} onClose={() => setDevicesOpen(false)} />
    </div>
  );
}
