import { useEffect, useState } from "react";
import { ArrowUpRight, Bot, Building2, ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";

import { ApiError, apiRequest } from "../shared/api";
import { useAuth } from "../shared/auth";
import type {
  PaginatedResponse,
  PortfolioAnalyticsResponse,
  RevenueTrendPoint,
  RiskAlertOut,
} from "../shared/types";
import { EmptyState, StatTile, StatusBadge, ToastBanner, formatDate, formatINR } from "../shared/ui";

function buildSplinePaths(points: number[]) {
  const width = 360;
  const height = 84;
  const padY = 12;
  if (points.length === 0) {
    return {
      line: `M 0 ${height - 16} L ${width} ${height - 16}`,
      area: `M 0 ${height - 16} L ${width} ${height - 16} L ${width} ${height} L 0 ${height} Z`,
      lastX: width,
      lastY: height - 16,
    };
  }
  const safe = points.length === 1 ? [points[0], points[0]] : points;
  const maxVal = Math.max(...safe, 1);
  const minVal = Math.min(...safe, 0);
  const span = Math.max(maxVal - minVal, 1);

  const coords = safe.map((val, idx) => {
    const x = (idx / (safe.length - 1)) * width;
    const y = height - padY - ((val - minVal) / span) * (height - padY * 2);
    return { x, y };
  });

  let line = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 1; i < coords.length; i += 1) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const cx = ((prev.x + curr.x) / 2).toFixed(1);
    line += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }

  const last = coords[coords.length - 1];
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;
  return { line, area, lastX: last.x, lastY: last.y };
}

const BENTO_SWATCHES = [
  { bg: "bg-[#8B7CFF]", text: "text-[#090A0E]", muted: "text-[#090A0E]/80", span: "sm:col-span-3 sm:row-span-2" },
  { bg: "bg-[#52F27A]", text: "text-[#090A0E]", muted: "text-[#090A0E]/80", span: "sm:col-span-3" },
  { bg: "bg-[#F7C547]", text: "text-[#090A0E]", muted: "text-[#090A0E]/80", span: "sm:col-span-3" },
];

export function OverviewPage() {
  const { user } = useAuth();
  const [portfolio, setPortfolio] = useState<PortfolioAnalyticsResponse | null>(null);
  const [trend, setTrend] = useState<RevenueTrendPoint[]>([]);
  const [alerts, setAlerts] = useState<RiskAlertOut[]>([]);
  const [riskCount, setRiskCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [portRes, trendRes, alertRes] = await Promise.all([
          apiRequest<PortfolioAnalyticsResponse>("/api/analytics/portfolio"),
          apiRequest<{ months: RevenueTrendPoint[] }>("/api/analytics/revenue-trend?months=6"),
          apiRequest<PaginatedResponse<RiskAlertOut>>("/api/alerts?status=active&limit=4"),
        ]);
        if (!cancelled) {
          setPortfolio(portRes);
          setTrend(trendRes.months);
          setAlerts(alertRes.items);
          setRiskCount(alertRes.total);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Unable to load portfolio telemetry");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-10 text-center text-sm text-[#8A909E]">
        Syncing live portfolio telemetry...
      </div>
    );
  }

  const kpis = portfolio?.kpis;
  const collectedValues = trend.map((m) => Number(m.collected_revenue));
  const expectedValues = trend.map((m) => Number(m.expected_revenue));
  const revenueSpline = buildSplinePaths(
    collectedValues.length > 0 ? collectedValues : [Number(kpis?.collected_revenue ?? 0)],
  );
  const expectedSpline = buildSplinePaths(
    expectedValues.length > 0 ? expectedValues : [Number(kpis?.expected_monthly_revenue ?? 0)],
  );

  const sortedProps = [...(portfolio?.properties ?? [])].sort((a, b) => b.total_beds - a.total_beds);
  const topThreeProps = sortedProps.slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2BE39B]">
            Portfolio Telemetry · {user?.full_name}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#F4F5F7] sm:text-4xl">
            Obsidian Bento Overview
          </h1>
          <p className="mt-1 text-xs text-[#8A909E]">
            Grounded on live PostgreSQL metrics for{" "}
            {portfolio ? formatDate(portfolio.billing_month) : "current cycle"}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-white/[0.08] bg-[#11131A] px-3 py-1.5 font-mono text-xs text-[#8A909E]">
            {kpis ? `${kpis.total_properties} PGs · ${kpis.total_beds} Beds` : "0 PGs"}
          </span>
        </div>
      </section>

      <ToastBanner message={error} onDismiss={() => setError(null)} />

      {/* Top 2 Wide Telemetry Spline Cards */}
      {kpis && (
        <section className="grid gap-4 lg:grid-cols-12">
          {/* Card 1: Collected Monthly Rent Spline */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6 lg:col-span-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8A909E]">
                  Collected Monthly Rent
                </p>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className="font-display text-3xl font-bold text-[#F4F5F7] tabular-nums">
                    {formatINR(kpis.collected_revenue)}
                  </span>
                  <span className="rounded-full border border-[#2BE39B]/30 bg-[#2BE39B]/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#2BE39B]">
                    {kpis.collection_rate.toFixed(1)}% collected
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#8A909E]">
                  of {formatINR(kpis.expected_monthly_revenue)} expected cycle · Razorpay &amp;
                  offline receipts
                </p>
              </div>
              <Link
                to="/owner/payments"
                aria-label="Open Rent & Receipts"
                className="rounded-xl border border-white/[0.08] bg-[#171A23] p-2 text-[#8A909E] transition hover:text-[#F4F5F7]"
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-5">
              <svg width="100%" height="92" viewBox="0 0 360 84" className="overflow-visible">
                <defs>
                  <linearGradient id="emeraldSplineFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2BE39B" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#2BE39B" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={revenueSpline.area} fill="url(#emeraldSplineFill)" />
                <path
                  d={expectedSpline.line}
                  fill="none"
                  stroke="rgba(138,144,158,0.35)"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <path
                  d={revenueSpline.line}
                  fill="none"
                  stroke="#2BE39B"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle cx={revenueSpline.lastX} cy={revenueSpline.lastY} r="4.5" fill="#2BE39B" />
              </svg>
              <div className="mt-2 flex items-center justify-between text-[11px] text-[#8A909E]">
                <span>{trend.length}-month collection curve</span>
                <span className="font-mono text-[#F4F5F7]">
                  {trend[0]?.billing_month ?? ""} → {trend[trend.length - 1]?.billing_month ?? ""}
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Occupied Bed Capacity & Telemetry */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6 lg:col-span-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8A909E]">
                  Occupied Bed Capacity
                </p>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className="font-display text-3xl font-bold text-[#F4F5F7] tabular-nums">
                    {kpis.occupied_beds} / {kpis.total_beds}
                  </span>
                  <span className="rounded-full border border-[#8B7CFF]/35 bg-[#8B7CFF]/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#B6ACFF]">
                    {kpis.occupancy_rate.toFixed(1)}% occupied
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#8A909E]">
                  {kpis.vacant_beds} vacant · {kpis.notice_period_beds} notice exits ·{" "}
                  {kpis.maintenance_beds} maintenance
                </p>
              </div>
              <Link
                to="/owner/inventory"
                aria-label="Open Properties & Beds"
                className="rounded-xl border border-white/[0.08] bg-[#171A23] p-2 text-[#8A909E] transition hover:text-[#F4F5F7]"
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <div className="mb-1.5 flex justify-between text-xs text-[#8A909E]">
                  <span>Portfolio Utilization</span>
                  <span className="font-mono font-semibold text-[#F4F5F7]">
                    {kpis.occupancy_rate.toFixed(1)}% / 100%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#171A23]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#8B7CFF] to-[#2BE39B]"
                    style={{ width: `${Math.min(100, kpis.occupancy_rate)}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8A909E]">
                    Vacant
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold text-[#F4F5F7]">
                    {kpis.vacant_beds}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8A909E]">
                    Notice Exits
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold text-[#F7C547]">
                    {kpis.notice_period_beds}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8A909E]">
                    Open Tickets
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold text-[#FF6A4D]">
                    {kpis.open_complaints}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Row 2: Compact Signal Row */}
      {kpis && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            label="Overdue Dues"
            value={formatINR(kpis.overdue_amount)}
            hint="Active & notice ledgers"
            delta={Number(kpis.overdue_amount) > 0 ? "Action" : "Clear"}
            accent={Number(kpis.overdue_amount) > 0 ? "terracotta" : "sage"}
          />
          <StatTile
            label="Expected Monthly"
            value={formatINR(kpis.expected_monthly_revenue)}
            hint="Full cycle target"
            accent="violet"
          />
          <StatTile
            label="Open Complaints"
            value={String(kpis.open_complaints).padStart(2, "0")}
            hint="Across active rooms"
            accent={kpis.open_complaints > 0 ? "amber" : "sage"}
          />
          <StatTile
            label="Active Risks"
            value={String(riskCount).padStart(2, "0")}
            hint="Vacancy, payment, maint"
            accent={riskCount > 0 ? "terracotta" : "sage"}
          />
        </section>
      )}

      {/* Row 3: Proportional Property Bento Grid + Inline Early-Warning Queue */}
      <section className="grid gap-4 lg:grid-cols-12">
        {/* Left: Occupancy & Revenue Bento by Property */}
        <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#F4F5F7]">
                Occupancy &amp; Revenue Bento by Property
              </h2>
              <p className="text-xs text-[#8A909E]">
                Proportional property capacity tiles and operational risk blocks
              </p>
            </div>
            <Link
              to="/owner/inventory"
              className="text-xs font-semibold text-[#2BE39B] hover:underline"
            >
              Bed Matrix →
            </Link>
          </div>

          {!portfolio || portfolio.properties.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-6 w-6" />}
              title="Add Your First PG Property"
              description="Create a PG property, add rooms and beds, and populate live Obsidian Bento telemetry."
              action={
                <Link
                  to="/owner/inventory"
                  className="inline-flex rounded-full bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#090A0E]"
                >
                  Open Inventory
                </Link>
              }
            />
          ) : (
            <>
              <div className="grid gap-2.5 sm:grid-cols-6">
                {topThreeProps.map((prop, idx) => {
                  const swatch = BENTO_SWATCHES[idx] ?? BENTO_SWATCHES[1];
                  return (
                    <Link
                      key={prop.property_id}
                      to="/owner/inventory"
                      className={`flex min-h-[122px] flex-col justify-between rounded-2xl p-4 transition hover:opacity-95 ${swatch.bg} ${swatch.text} ${swatch.span}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-[0.12em]">
                          {prop.area}
                        </span>
                        <span className="rounded-full bg-black/15 px-2 py-0.5 font-mono text-[10px] font-bold">
                          {prop.occupancy_rate.toFixed(0)}%
                        </span>
                      </div>
                      <div>
                        <p className="text-base font-bold leading-tight">{prop.name}</p>
                        <p className={`mt-1 font-mono text-xs font-semibold ${swatch.muted}`}>
                          {prop.occupied_beds}/{prop.total_beds} beds ·{" "}
                          {formatINR(prop.collected_revenue)}
                        </p>
                      </div>
                    </Link>
                  );
                })}

                {kpis && (
                  <>
                    <Link
                      to="/owner/payments"
                      className="flex min-h-[104px] flex-col justify-between rounded-2xl bg-[#FF6A3D] p-4 text-[#090A0E] transition hover:opacity-95 sm:col-span-3"
                    >
                      <span className="text-[10px] font-bold uppercase tracking-[0.12em]">
                        OVERDUE DUES
                      </span>
                      <div>
                        <p className="font-mono text-xl font-extrabold tabular-nums">
                          {formatINR(kpis.overdue_amount)}
                        </p>
                        <p className="text-[11px] font-semibold text-[#090A0E]/80">
                          Open rent ledger →
                        </p>
                      </div>
                    </Link>

                    <Link
                      to="/owner/tenancies"
                      className="flex min-h-[104px] flex-col justify-between rounded-2xl border border-white/[0.1] bg-[#171A23] p-4 text-[#F4F5F7] transition hover:border-white/25 sm:col-span-3"
                    >
                      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8A909E]">
                        NOTICE EXITS
                      </span>
                      <div>
                        <p className="font-mono text-xl font-extrabold text-[#F7C547]">
                          {kpis.notice_period_beds} beds
                        </p>
                        <p className="text-[11px] text-[#8A909E]">
                          {kpis.open_complaints} open maintenance tickets
                        </p>
                      </div>
                    </Link>
                  </>
                )}
              </div>

              {/* Property Telemetry List */}
              <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#171A23] px-4">
                {sortedProps.map((prop) => (
                  <div
                    key={prop.property_id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#F4F5F7]">{prop.name}</p>
                      <p className="text-[#8A909E]">{prop.area}</p>
                    </div>
                    <div className="flex items-center gap-4 font-mono">
                      <span className="text-[#F4F5F7]">
                        {prop.occupied_beds}/{prop.total_beds} beds
                      </span>
                      <span className="text-[#2BE39B] tabular-nums">
                        {formatINR(prop.collected_revenue)}
                      </span>
                      <span className="text-[#FF6A4D]">{prop.open_complaints} tkt</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Right: Inline Early-Warning Action Queue */}
        <div className="flex flex-col justify-between space-y-4 rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 lg:col-span-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#FF6A4D]" />
                <h2 className="text-base font-bold text-[#F4F5F7]">Early-Warning Action Queue</h2>
              </div>
              <span className="rounded-full border border-[#FF6A4D]/35 bg-[#FF6A4D]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#FF8A70]">
                {riskCount} Active
              </span>
            </div>

            {alerts.length === 0 ? (
              <div className="rounded-2xl border border-[#2BE39B]/25 bg-[#2BE39B]/10 p-5 text-xs text-[#2BE39B]">
                No active vacancy, payment, or maintenance risk alerts detected. Run scoring anytime
                inside Risk Centre.
              </div>
            ) : (
              <div className="space-y-2.5">
                {alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#171A23] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#F7C547]">
                        {alert.risk_type} · {alert.urgency}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#F4F5F7]">
                          {alert.score}/100
                        </span>
                        <StatusBadge value={alert.urgency} />
                      </div>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#F4F5F7]">{alert.reason}</p>
                    <p className="mt-2 text-xs font-semibold text-[#2BE39B]">
                      Action: {alert.recommended_action}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 border-t border-white/[0.08] pt-4">
            <Link
              to="/owner/alerts"
              className="inline-flex items-center justify-center rounded-xl border border-white/[0.1] bg-[#171A23] px-3 py-2.5 text-xs font-semibold text-[#F4F5F7] transition hover:border-white/25"
            >
              Risk Centre →
            </Link>
            <Link
              to="/owner/ai"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#8B7CFF]/20 px-3 py-2.5 text-xs font-semibold text-[#C8C0FF] transition hover:bg-[#8B7CFF]/30"
            >
              <Bot className="h-3.5 w-3.5" />
              <span>AI SQL Copilot</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
