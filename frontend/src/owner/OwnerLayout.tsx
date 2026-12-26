
import type { ReactNode } from "react";
import {
  Bot,
  Building2,
  CreditCard,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wrench,
  Command,
  ChevronRight,
} from "lucide-react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../shared/auth";

const OWNER_NAV = [
  { to: "/owner", label: "Overview", end: true, icon: LayoutDashboard, section: "WORKSPACE" },
  { to: "/owner/inventory", label: "Properties & Beds", end: false, icon: Building2 },
  { to: "/owner/tenancies", label: "Move-In / Out", end: false, icon: UserCheck },
  { to: "/owner/payments", label: "Rent & Receipts", end: false, icon: CreditCard },
  { to: "/owner/complaints", label: "Complaints", end: false, icon: Wrench, section: "MANAGEMENT" },
  { to: "/owner/ai", label: "AI Copilot", end: false, icon: Bot },
  { to: "/owner/alerts", label: "Risk Centre", end: false, icon: ShieldAlert },
  { to: "/owner/reports", label: "Weekly Reports", end: false, icon: FileBarChart2 },
];

export function OwnerLayout({ children }: { children?: ReactNode }) {
  const { user, logout } = useAuth();

  const navigation = (
    <nav className="space-y-1">
      {OWNER_NAV.map((item) => {
        const Icon = item.icon;
        return (
          <div key={item.to}>
            {item.section && (
              <p className="mb-2 mt-6 px-3 text-[10px] font-bold tracking-[0.18em] text-[#626978]">
                {item.section}
              </p>
            )}
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `group relative flex items-center justify-between rounded-xl px-3 py-3 text-[13px] font-medium transition-all duration-200 ${
                  isActive
                    ? "border border-[#FF6A3D]/20 bg-[#FF6A3D]/[0.09] text-white"
                    : "border border-transparent text-[#9298A6] hover:bg-white/[0.045] hover:text-white"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-3">
                    <Icon className={`h-[17px] w-[17px] ${isActive ? "text-[#FF7954]" : "text-[#737B8C] group-hover:text-white"}`} />
                    {item.label}
                  </span>
                  {isActive && <ChevronRight className="h-4 w-4 text-[#FF7954]" />}
                </>
              )}
            </NavLink>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#090A0E] text-[#F4F5F7]">
      <div className="mx-auto flex min-h-screen max-w-[1600px]">

        {/* Desktop Sidebar */}
        <aside className="no-print hidden w-[255px] shrink-0 flex-col border-r border-white/[0.07] bg-[#0C0E14] lg:flex">
          <div className="flex h-[76px] items-center gap-3 border-b border-white/[0.07] px-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF6A3D] text-sm font-black text-[#090A0E] shadow-[0_0_24px_rgba(255,106,61,0.2)]">
              PG
            </div>
            <div>
              <p className="font-display text-[16px] font-bold tracking-tight">PGPilot<span className="text-[#FF7954]"> AI</span></p>
              <p className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-[#777F90]">OWNER CONTROL CENTER</p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-5">
            <div className="mb-5 flex items-center gap-2 rounded-lg border border-white/[0.07] bg-[#11131A] px-3 py-2.5">
              <Command className="h-4 w-4 text-[#FF7954]" />
              <span className="text-[11px] font-medium text-[#9298A6]">Operations Workspace</span>
              <span className="ml-auto rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] text-[#777F90]">LIVE</span>
            </div>
            {navigation}
          </div>

          <div className="border-t border-white/[0.07] p-4">
            <div className="mb-3 rounded-xl border border-white/[0.07] bg-[#11131A] p-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#8B7CFF]/15 text-xs font-bold text-[#A99EFF]">
                  {user?.full_name?.charAt(0)?.toUpperCase() || "O"}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">{user?.full_name}</p>
                  <p className="truncate text-[10px] text-[#777F90]">{user?.email}</p>
                </div>
              </div>
            </div>
            <button onClick={logout} type="button" className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#9298A6] transition hover:bg-red-500/10 hover:text-red-400">
              <LogOut className="h-4 w-4" /> Sign Out
            </button>
            <p className="mt-4 px-2 text-[9px] tracking-wider text-[#515867]">PGPILOT AI · OWNER EDITION</p>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print sticky top-0 z-30 border-b border-white/[0.07] bg-[#0C0E14]/95 px-4 py-4 backdrop-blur-xl sm:px-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 lg:hidden">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF6A3D] text-xs font-black text-[#090A0E]">PG</div>
                <div>
                  <p className="font-display text-sm font-bold">PGPilot AI</p>
                  <p className="text-[9px] uppercase tracking-widest text-[#777F90]">Owner workspace</p>
                </div>
              </div>

              <div className="hidden lg:block">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#777F90]">Workspace / Owner</p>
                <p className="mt-1 text-sm font-semibold text-white">Property Operations</p>
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                {user?.is_admin && (
                  <Link to="/admin" className="inline-flex items-center gap-2 rounded-lg border border-[#F7C547]/20 bg-[#F7C547]/[0.08] px-3 py-2 text-xs font-semibold text-[#F7C547] hover:bg-[#F7C547]/15">
                    <ShieldCheck className="h-4 w-4" /> Founder Admin
                  </Link>
                )}
                <Link to="/owner/ai" className="inline-flex items-center gap-2 rounded-lg border border-[#8B7CFF]/25 bg-[#8B7CFF]/[0.08] px-3 py-2 text-xs font-semibold text-[#B4A9FF] transition hover:bg-[#8B7CFF]/15">
                  <Sparkles className="h-4 w-4" /> AI Copilot
                </Link>
                <Link to="/owner/tenancies" className="inline-flex items-center gap-2 rounded-lg bg-[#FF6A3D] px-3 py-2 text-xs font-bold text-[#090A0E] transition hover:bg-[#FF825F]">
                  <Plus className="h-4 w-4" /> New Move-In
                </Link>
                <button onClick={logout} type="button" className="rounded-lg border border-white/[0.08] p-2 text-[#9298A6] hover:text-white lg:hidden" aria-label="Sign out">
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Mobile navigation */}
            <nav className="mt-4 flex gap-2 overflow-x-auto pb-1 lg:hidden">
              {OWNER_NAV.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) =>
                  `shrink-0 rounded-lg px-3 py-2 text-[11px] font-semibold transition ${
                    isActive ? "bg-[#FF6A3D] text-[#090A0E]" : "border border-white/[0.08] bg-[#11131A] text-[#9298A6]"
                  }`
                }>
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </header>

          <main className="mx-auto w-full max-w-[1450px] flex-1 px-4 py-6 sm:px-7 lg:px-9 lg:py-8">
            {children ?? <Outlet />}
          </main>
        </div>
      </div>
    </div>
  );
}
