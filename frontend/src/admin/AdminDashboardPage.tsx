import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Coins,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";

import { ApiError, apiRequest } from "../shared/api";
import { useAuth } from "../shared/auth";
import type {
  AdminActionResponse,
  AdminOverviewResponse,
  AdminSystemStatus,
  SecurityAuditEvent,
} from "../shared/types";
import { StatTile, StatusBadge, ToastBanner, formatDate, formatINR } from "../shared/ui";

export function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditEvent[]>([]);
  const [systemStatus, setSystemStatus] = useState<AdminSystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingRates, setSavingRates] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [tab, setTab] = useState<"earnings" | "owners" | "students" | "security">("earnings");
  const [earningFilter, setEarningFilter] = useState<"all" | "accrued" | "settled">("all");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [rates, setRates] = useState({
    rent_commission_percent: "2.50",
    move_in_booking_fee: "499.00",
    per_bed_saas_fee: "49.00",
  });

  async function loadOverview() {
    setLoading(true);
    setError(null);
    try {
      const [res, logsRes, statusRes] = await Promise.all([
        apiRequest<AdminOverviewResponse>("/api/admin/overview"),
        apiRequest<{ items: SecurityAuditEvent[] }>("/api/admin/audit-logs?limit=40"),
        apiRequest<AdminSystemStatus>("/api/admin/system-status"),
      ]);
      setData(res);
      setAuditLogs(logsRes.items);
      setSystemStatus(statusRes);
      setRates({
        rent_commission_percent: String(res.monetization.rent_commission_percent),
        move_in_booking_fee: String(res.monetization.move_in_booking_fee),
        per_bed_saas_fee: String(res.monetization.per_bed_saas_fee),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load Platform Admin data");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  async function handleSaveRates(e: FormEvent) {
    e.preventDefault();
    setSavingRates(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest("/api/admin/monetization", {
        method: "PATCH",
        body: {
          rent_commission_percent: Number(rates.rent_commission_percent),
          move_in_booking_fee: Number(rates.move_in_booking_fee),
          per_bed_saas_fee: Number(rates.per_bed_saas_fee),
        },
      });
      setSuccess("Platform commission & SaaS monetization rates updated.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save rates");
    } finally {
      setSavingRates(false);
    }
  }

  async function handleBackfill() {
    setBusyAction(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<AdminActionResponse>("/api/admin/earnings/backfill", {
        method: "POST",
      });
      setSuccess(res.message);
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Backfill failed");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleGenerateSaaS() {
    setBusyAction(true);
    setError(null);
    setSuccess(null);
    const firstOfMonth = `${new Date().toISOString().slice(0, 7)}-01`;
    try {
      const res = await apiRequest<AdminActionResponse>("/api/admin/earnings/generate-saas", {
        method: "POST",
        body: { billing_month: firstOfMonth },
      });
      setSuccess(res.message);
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "SaaS billing generation failed");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSettleEarning(id: string) {
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<AdminActionResponse>(`/api/admin/earnings/${id}/settle`, {
        method: "POST",
      });
      setSuccess(res.message);
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not settle earning");
    }
  }

  async function handleSettleOwner(ownerId: string) {
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<AdminActionResponse>(
        `/api/admin/earnings/settle-owner/${ownerId}`,
        { method: "POST" }
      );
      setSuccess(res.message);
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not settle owner earnings");
    }
  }

  const kpis = data?.kpis;
  const filteredEarnings =
    data?.earnings.filter((e) => earningFilter === "all" || e.status === earningFilter) ?? [];

  return (
    <div className="obsidian-grid-bg min-h-screen bg-[#090A0E] text-[#F4F5F7]">
      <header className="border-b border-white/[0.08] bg-[#0C0E14]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#2BE39B] to-[#8B7CFF] text-xs font-extrabold text-[#090A0E]">
              PG
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-bold text-[#F4F5F7]">PGPilot AI</span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#F7C547]/40 bg-[#F7C547]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F7C547]">
                  <ShieldCheck className="h-3 w-3" />
                  <span>Founder Admin</span>
                </span>
              </div>
              <p className="text-[11px] text-[#8A909E]">{user?.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user && user.role !== "admin" && (
              <Link
                to={user.role === "owner" ? "/owner" : "/student"}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#11131A] px-3.5 py-1.5 text-xs font-semibold text-[#F4F5F7] hover:border-white/25"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Workspace</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#11131A] px-3.5 py-1.5 text-xs font-semibold text-[#F4F5F7] hover:border-[#2BE39B]"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#2BE39B]" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#11131A] px-3.5 py-1.5 text-xs font-semibold text-[#8A909E] hover:text-[#F4F5F7]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-8">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2BE39B]">
            Restricted Platform Intelligence
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#F4F5F7] sm:text-3xl">
            Platform Users, Commissions &amp; Revenue
          </h1>
        </div>

        <ToastBanner message={error} onDismiss={() => setError(null)} />
        <ToastBanner message={success} kind="success" onDismiss={() => setSuccess(null)} />

        {loading || !kpis || !data ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-10 text-center text-sm text-[#8A909E]">
            Loading founder platform metrics...
          </div>
        ) : (
          <>
            {/* Top 4 KPI Tiles */}
            <section className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile
                label="Registered PG Owners"
                value={String(kpis.total_owners)}
                hint={`${kpis.active_owners} active · ${kpis.total_properties} PG properties`}
                accent="violet"
              />
              <StatTile
                label="Students Onboarded"
                value={String(kpis.total_students)}
                hint={`${kpis.onboarded_residents} in beds · ${kpis.pending_consent_students} pending consent`}
                accent="sage"
              />
              <StatTile
                label="Platform Revenue Earned"
                value={formatINR(kpis.total_platform_earned)}
                hint={`${formatINR(kpis.accrued_unsettled)} accrued · ${formatINR(kpis.settled_revenue)} settled`}
                accent="sage"
              />
              <StatTile
                label="Projected Monthly SaaS"
                value={formatINR(kpis.projected_monthly_saas)}
                hint={`${kpis.total_beds} total beds (${kpis.occupancy_rate.toFixed(1)}% occ)`}
                accent="amber"
              />
            </section>

            {/* Revenue Breakdown + Commission Controls */}
            <section className="grid gap-4 lg:grid-cols-12">
              <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-6">
                <div className="flex items-center gap-2">
                  <Coins className="h-4 w-4 text-[#2BE39B]" />
                  <h2 className="text-base font-bold text-[#F4F5F7]">
                    How PGPilot Earns (Revenue Streams)
                  </h2>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
                      Rent &amp; Deposit Commissions
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#2BE39B] tabular-nums">
                      {formatINR(kpis.rent_commission_earned)}
                    </p>
                    <p className="mt-1 text-xs text-[#8A909E]">
                      From {formatINR(kpis.total_gmv_collected)} total GMV collected
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
                      Student Move-In Fees
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#8B7CFF] tabular-nums">
                      {formatINR(kpis.move_in_fees_earned)}
                    </p>
                    <p className="mt-1 text-xs text-[#8A909E]">
                      Flat placement fee per onboarded stay
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
                      Owner SaaS Subscriptions
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#F7C547] tabular-nums">
                      {formatINR(kpis.saas_fees_earned)}
                    </p>
                    <p className="mt-1 text-xs text-[#8A909E]">
                      Monthly per-bed platform plan billed
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
                      Accrued Unsettled Balance
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#FF6A4D] tabular-nums">
                      {formatINR(kpis.accrued_unsettled)}
                    </p>
                    <p className="mt-1 text-xs text-[#8A909E]">
                      Ready to collect from owners
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleGenerateSaaS()}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#8B7CFF] px-4 py-2.5 text-xs font-bold text-[#090A0E] transition hover:opacity-90 disabled:opacity-60"
                  >
                    <CalendarPlus className="h-4 w-4" />
                    <span>Bill Monthly SaaS ({formatINR(kpis.projected_monthly_saas)})</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleBackfill()}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-[#171A23] px-4 py-2.5 text-xs font-semibold text-[#F4F5F7] hover:border-[#2BE39B] disabled:opacity-60"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[#2BE39B]" />
                    <span>Sync Past Payments/Move-Ins</span>
                  </button>
                </div>
              </div>

              {/* Live Commission Rules Form */}
              <form
                onSubmit={handleSaveRates}
                className="flex flex-col justify-between space-y-4 rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-6"
              >
                <div>
                  <h2 className="text-base font-bold text-[#F4F5F7]">
                    Configure Commission &amp; SaaS Pricing
                  </h2>
                  <p className="mt-1 text-xs text-[#8A909E]">
                    New payments and move-ins automatically accrue earnings using these live rates.
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
                        Rent Commission (%)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={30}
                        required
                        value={rates.rent_commission_percent}
                        onChange={(e) =>
                          setRates((r) => ({ ...r, rent_commission_percent: e.target.value }))
                        }
                        className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-3.5 py-2.5 font-mono text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
                        Move-In Fee (₹)
                      </label>
                      <input
                        type="number"
                        step="1"
                        min={0}
                        required
                        value={rates.move_in_booking_fee}
                        onChange={(e) =>
                          setRates((r) => ({ ...r, move_in_booking_fee: e.target.value }))
                        }
                        className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-3.5 py-2.5 font-mono text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
                        SaaS / Bed / Mo (₹)
                      </label>
                      <input
                        type="number"
                        step="1"
                        min={0}
                        required
                        value={rates.per_bed_saas_fee}
                        onChange={(e) =>
                          setRates((r) => ({ ...r, per_bed_saas_fee: e.target.value }))
                        }
                        className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-3.5 py-2.5 font-mono text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
                  <span className="text-xs text-[#8A909E]">
                    Last updated {formatDate(data.monetization.updated_at)}
                  </span>
                  <button
                    type="submit"
                    disabled={savingRates}
                    className="rounded-full bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#090A0E] transition hover:bg-[#52F27A] disabled:opacity-60"
                  >
                    {savingRates ? "Saving..." : "Save Monetization Rules"}
                  </button>
                </div>
              </form>
            </section>

            {/* Directory & Earnings Tabs */}
            <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: "earnings" as const, label: `Earnings (${data.earnings.length})`, icon: Coins },
                    { id: "owners" as const, label: `PG Owners (${data.owners.length})`, icon: Building2 },
                    { id: "students" as const, label: `Students (${data.students.length})`, icon: Users },
                    { id: "security" as const, label: `Security & Audit (${auditLogs.length})`, icon: ShieldCheck },
                  ].map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
                          tab === t.id
                            ? "bg-[#2BE39B] text-[#090A0E]"
                            : "border border-white/[0.08] bg-[#171A23] text-[#8A909E] hover:text-[#F4F5F7]"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {tab === "earnings" && (
                  <div className="flex gap-1.5">
                    {(["all", "accrued", "settled"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setEarningFilter(f)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                          earningFilter === f
                            ? "bg-[#8B7CFF] text-[#090A0E]"
                            : "border border-white/[0.08] bg-[#171A23] text-[#8A909E]"
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Tab 1: Earnings */}
              {tab === "earnings" && (
                <div className="mt-4">
                  {filteredEarnings.length === 0 ? (
                    <p className="py-6 text-center text-sm text-[#8A909E]">
                      No earning entries match this filter yet.
                    </p>
                  ) : (
                    <>
                      <div className="space-y-2.5 md:hidden">
                        {filteredEarnings.map((e) => (
                          <div
                            key={e.id}
                            className="rounded-xl border border-white/[0.08] bg-[#171A23] p-4 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-[#F4F5F7]">{e.owner_name}</p>
                                <p className="text-[#8A909E]">{e.description}</p>
                              </div>
                              <StatusBadge value={e.status} />
                            </div>
                            <div className="mt-3 flex items-center justify-between">
                              <span className="font-mono text-base font-bold text-[#2BE39B]">
                                {formatINR(e.earned_amount)}
                              </span>
                              {e.status === "accrued" && (
                                <button
                                  type="button"
                                  onClick={() => void handleSettleEarning(e.id)}
                                  className="rounded-lg bg-[#2BE39B] px-3 py-1.5 font-bold text-[#090A0E]"
                                >
                                  Mark Settled
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="hidden overflow-x-auto md:block">
                        <table className="w-full text-left text-sm">
                          <thead>
                            <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-[#8A909E]">
                              <th className="pb-2.5 pr-4">Date</th>
                              <th className="pb-2.5 pr-4">Owner</th>
                              <th className="pb-2.5 pr-4">Stream</th>
                              <th className="pb-2.5 pr-4">Description</th>
                              <th className="pb-2.5 pr-4">Earned</th>
                              <th className="pb-2.5 pr-4">Status</th>
                              <th className="pb-2.5 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.06]">
                            {filteredEarnings.map((e) => (
                              <tr key={e.id}>
                                <td className="whitespace-nowrap py-3 pr-4 text-xs text-[#8A909E]">
                                  {formatDate(e.created_at)}
                                </td>
                                <td className="py-3 pr-4 font-semibold text-[#F4F5F7]">
                                  {e.owner_name}
                                </td>
                                <td className="whitespace-nowrap py-3 pr-4 text-xs capitalize text-[#B4BAC6]">
                                  {e.source_type.replace(/_/g, " ")}
                                </td>
                                <td className="py-3 pr-4 text-xs text-[#8A909E]">
                                  {e.description}
                                </td>
                                <td className="whitespace-nowrap py-3 pr-4 font-mono font-bold text-[#2BE39B] tabular-nums">
                                  {formatINR(e.earned_amount)}
                                </td>
                                <td className="py-3 pr-4">
                                  <StatusBadge value={e.status} />
                                </td>
                                <td className="py-3 text-right">
                                  {e.status === "accrued" && (
                                    <button
                                      type="button"
                                      onClick={() => void handleSettleEarning(e.id)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-[#2BE39B] px-3 py-1.5 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A]"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      <span>Settle</span>
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Tab 2: Registered Owners */}
              {tab === "owners" && (
                <div className="mt-4 space-y-3">
                  {data.owners.map((o) => (
                    <div
                      key={o.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#171A23] p-4"
                    >
                      <div>
                        <p className="font-bold text-[#F4F5F7]">{o.full_name}</p>
                        <p className="text-xs text-[#8A909E]">
                          {o.email} · {o.phone}
                        </p>
                        <p className="mt-1 text-xs text-[#B4BAC6]">
                          {o.properties_count} PG(s) · {o.occupied_beds}/{o.total_beds} beds ·{" "}
                          {o.active_residents} resident(s)
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-4">
                        <div className="text-right text-xs">
                          <p className="text-[#8A909E]">
                            GMV:{" "}
                            <span className="font-mono font-semibold text-[#F4F5F7]">
                              {formatINR(o.gmv_collected)}
                            </span>
                          </p>
                          <p className="text-[#2BE39B]">
                            Earned:{" "}
                            <span className="font-mono font-bold">
                              {formatINR(o.platform_earned)}
                            </span>
                          </p>
                        </div>
                        {Number(o.accrued_unsettled) > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleSettleOwner(o.id)}
                            className="rounded-xl bg-[#2BE39B] px-3.5 py-2 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A]"
                          >
                            Settle {formatINR(o.accrued_unsettled)}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Tab 3: Students Onboarded */}
              {tab === "students" && (
                <div className="mt-4 space-y-2.5">
                  {data.students.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#171A23] p-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-[#F4F5F7]">{s.full_name}</p>
                          <StatusBadge value={s.is_active ? "active" : "pending"} />
                        </div>
                        <p className="mt-0.5 text-xs text-[#8A909E]">
                          {s.email} · {s.phone} · {s.auth_provider}
                        </p>
                      </div>
                      <div className="text-right text-xs">
                        {s.active_pg_name ? (
                          <p className="font-semibold text-[#2BE39B]">
                            {s.active_pg_name} ({s.active_unit})
                          </p>
                        ) : (
                          <p className="text-[#8A909E]">Not assigned to a bed yet</p>
                        )}
                        <p className="text-[11px] text-[#8A909E]">
                          Joined {formatDate(s.created_at)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Tab 4: Security Posture, Priority Queues & Audit Log */}
              {tab === "security" && (
                <div className="mt-4 space-y-4">
                  {systemStatus && (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#8A909E]">
                          Region / Instance
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-[#2BE39B]">
                          {systemStatus.region} ({systemStatus.instance_id})
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#8A909E]">
                          Priority Job Queues
                        </p>
                        <p className="mt-1 font-mono text-xs text-[#F4F5F7]">
                          P0: {systemStatus.priority_queues.p0_critical} · P1:{" "}
                          {systemStatus.priority_queues.p1_high} · P2:{" "}
                          {systemStatus.priority_queues.p2_low} · DLQ:{" "}
                          {systemStatus.priority_queues.dlq}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#8A909E]">
                          Guards Active
                        </p>
                        <p className="mt-1 text-xs font-semibold text-[#F4F5F7]">
                          WAF · DDoS · SSRF · Egress · AES-GCM · 1-Device
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#8A909E]">
                          Per-Customer Quotas
                        </p>
                        <p className="mt-1 font-mono text-xs text-[#F4F5F7]">
                          {systemStatus.quotas.customer_rpm_limit} RPM ·{" "}
                          {systemStatus.quotas.ai_daily_quota_per_owner} AI/day
                        </p>
                      </div>
                    </div>
                  )}

                  {auditLogs.length === 0 ? (
                    <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-6 text-center text-xs text-[#8A909E]">
                      No security audit events recorded yet.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {auditLogs.map((ev, idx) => (
                        <div
                          key={`${ev.event_type}-${ev.recorded_at}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#171A23] px-4 py-3 text-xs"
                        >
                          <div>
                            <span className="font-mono font-bold text-[#F4F5F7]">
                              {ev.event_type}
                            </span>
                            <span className="ml-2 text-[#8A909E]">
                              {ev.path || ""} · IP {ev.ip_address || "unknown"}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge value={ev.severity} />
                            <span className="font-mono text-[11px] text-[#8A909E]">
                              {formatDate(ev.recorded_at)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
