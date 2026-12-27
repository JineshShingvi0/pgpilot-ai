import { useEffect, useState, type ReactNode } from "react";
import {
  Bot,
  Building2,
  CreditCard,
  FileBarChart2,
  Laptop,
  LayoutDashboard,
  LogOut,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wrench,
} from "lucide-react";
import { Link, NavLink, Outlet } from "react-router-dom";

import { CommandPalette } from "../shared/CommandPalette";
import { SecurityDevicesDrawer } from "../shared/SecurityDevicesDrawer";
import { useAuth } from "../shared/auth";

const OWNER_NAV = [
  { to: "/owner", label: "Overview", end: true, icon: LayoutDashboard },
  { to: "/owner/inventory", label: "Properties & Beds", end: false, icon: Building2 },
  { to: "/owner/tenancies", label: "Move-In / Out", end: false, icon: UserCheck },
  { to: "/owner/payments", label: "Rent & Receipts", end: false, icon: CreditCard },
  { to: "/owner/complaints", label: "Complaints", end: false, icon: Wrench },
  { to: "/owner/ai", label: "AI Copilot", end: false, icon: Bot },
  { to: "/owner/alerts", label: "Risk Centre", end: false, icon: ShieldAlert },
  { to: "/owner/reports", label: "Weekly Reports", end: false, icon: FileBarChart2 },
];

export function OwnerLayout({ children }: { children?: ReactNode }) {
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
      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        {/* Left Navigation Rail (Desktop) */}
        <aside className="no-print hidden w-[238px] shrink-0 flex-col justify-between border-r border-white/[0.08] bg-[#0C0E14] px-4 py-6 lg:flex">
          <div>
            <Link to="/owner" className="flex items-center gap-3 px-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2BE39B] text-xs font-extrabold text-[#090A0E]">
                PG
              </div>
              <div>
                <p className="font-display text-sm font-bold tracking-tight text-[#F4F5F7]">
                  PGPilot AI
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A909E]">
                  Owner Console
                </p>
              </div>
            </Link>

            <nav className="mt-7 space-y-1">
              {OWNER_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                        isActive
                          ? "border border-white/[0.1] bg-white/[0.07] text-[#F4F5F7]"
                          : "border border-transparent text-[#8A909E] hover:bg-white/[0.04] hover:text-[#F4F5F7]"
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex items-center gap-2.5">
                          <Icon
                            className={`h-4 w-4 ${isActive ? "text-[#2BE39B]" : "text-[#8A909E]"}`}
                          />
                          <span>{item.label}</span>
                        </span>
                        {isActive && <span className="h-1.5 w-1.5 rounded-full bg-[#2BE39B]" />}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          <div className="space-y-3 border-t border-white/[0.08] pt-4">
            <div className="rounded-xl border border-white/[0.08] bg-[#11131A] p-3">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#2BE39B]" />
                <span className="truncate text-xs font-semibold text-[#F4F5F7]">
                  {user?.full_name}
                </span>
              </div>
              <p className="mt-0.5 truncate pl-4 text-[11px] text-[#8A909E]">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-[#11131A] px-3 py-2 text-xs font-semibold text-[#8A909E] transition hover:border-white/20 hover:text-[#F4F5F7]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Main Command Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print border-b border-white/[0.08] bg-[#0C0E14]/90 px-4 py-3.5 backdrop-blur-md sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 lg:hidden">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#2BE39B] text-xs font-extrabold text-[#090A0E]">
                  PG
                </div>
                <div>
                  <span className="font-display text-sm font-bold text-[#F4F5F7]">PGPilot AI</span>
                  <span className="ml-2 rounded-full border border-white/[0.1] bg-[#171A23] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#8A909E]">
                    Owner
                  </span>
                </div>
              </div>

              <div className="hidden items-center gap-2 text-xs text-[#8A909E] lg:flex">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2BE39B]" />
                <span>Live Operations Workspace</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCmdOpen(true)}
                  aria-label="Open quick search"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#11131A] px-3 py-1.5 text-xs font-semibold text-[#8A909E] transition hover:border-white/25 hover:text-[#F4F5F7]"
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
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#11131A] px-3 py-1.5 text-xs font-semibold text-[#8A909E] transition hover:border-[#2BE39B]/40 hover:text-[#F4F5F7]"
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
                <Link
                  to="/owner/ai"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#11131A] px-3.5 py-1.5 text-xs font-semibold text-[#F4F5F7] transition hover:border-[#8B7CFF]/50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#8B7CFF]" />
                  <span>Ask AI Copilot</span>
                </Link>
                <Link
                  to="/owner/tenancies"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#2BE39B] px-3.5 py-1.5 text-xs font-bold text-[#090A0E] transition hover:bg-[#52F27A]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Guided Move-In</span>
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#11131A] px-3 py-1.5 text-xs font-semibold text-[#8A909E] transition hover:text-[#F4F5F7] lg:hidden"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>

            {/* Mobile Horizontal Rail */}
            <nav className="mt-3 flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
              {OWNER_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-[#2BE39B] text-[#090A0E]"
                        : "border border-white/[0.08] bg-[#11131A] text-[#8A909E] hover:text-[#F4F5F7]"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8">
            {children ?? <Outlet />}
          </main>
        </div>
      </div>
      <CommandPalette
        role="owner"
        isAdmin={Boolean(user?.is_admin)}
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
      />
      <SecurityDevicesDrawer open={devicesOpen} onClose={() => setDevicesOpen(false)} />
    </div>
  );
}
