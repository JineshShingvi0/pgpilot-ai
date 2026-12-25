import { useEffect, useState } from "react";
import { ArrowUpRight, Bot, Building2 } from "lucide-react";
import { Link } from "react-router-dom";

import { ApiError, apiRequest } from "../shared/api";
import { useAuth } from "../shared/auth";
import type {
  PaginatedResponse,
  PortfolioAnalyticsResponse,
  RevenueTrendPoint,
  RiskAlertOut,
} from "../shared/types";
import { EmptyState, StatTile, ToastBanner, formatDate, formatINR } from "../shared/ui";

export function OverviewPage() {
  const { user } = useAuth();
  const [portfolio, setPortfolio] = useState<PortfolioAnalyticsResponse | null>(null);
  const [trend, setTrend] = useState<RevenueTrendPoint[]>([]);
  const [topRisk, setTopRisk] = useState<RiskAlertOut | null>(null);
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
          apiRequest<PaginatedResponse<RiskAlertOut>>("/api/alerts?status=active&limit=3"),
        ]);
        if (!cancelled) {
          setPortfolio(portRes);
          setTrend(trendRes.months);
          setTopRisk(alertRes.items[0] ?? null);
          setRiskCount(alertRes.total);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Unable to load portfolio signals");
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
      <div className="rounded-[24px] border border-[#E3E1D8] bg-[#FAF9F6] p-10 text-center text-sm text-[#686A63]">
        Syncing live portfolio signals...
      </div>
    );
  }

  const kpis = portfolio?.kpis;
  const collectedCompact = kpis ? formatINR(kpis.collected_revenue) : "₹0";
  const overdueCompact = kpis ? formatINR(kpis.overdue_amount) : "₹0";

  return (
    <div className="space-y-6">
      {/* Editorial 2-Column Masthead */}
      <section className="grid gap-4 lg:grid-cols-12 lg:items-end">
        <h1 className="text-3xl font-bold leading-[1.08] tracking-tight text-[#141513] sm:text-4xl lg:col-span-6">
          Your PG portfolio,
          <br />
          read as live signals.
        </h1>
        <p className="text-sm leading-relaxed text-[#686A63] lg:col-span-6">
          Every occupancy shift, Razorpay settlement, and room complaint gathered into one calm
          operational surface — grounded in live PostgreSQL telemetry for{" "}
          {portfolio ? formatDate(portfolio.billing_month) : "current cycle"}.
        </p>
      </section>

      <ToastBanner message={error} onDismiss={() => setError(null)} />

      {/* Row 1: 5 Tactile Signal Matrix Tiles */}
      {kpis && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="flex min-h-[126px] flex-col justify-between rounded-[20px] border border-[#E3E1D8] bg-[#FAF9F6] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#686A63]">Portfolio</span>
              <span className="h-2 w-2 rounded-full bg-[#141513]" />
            </div>
            <div>
              <p className="text-base font-bold text-[#141513]">{user?.full_name}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="rounded-full border border-[#E3E1D8] bg-white px-2.5 py-0.5 text-[10px] font-semibold">
                  {kpis.total_properties} PGs
                </span>
                <span className="rounded-full border border-[#E3E1D8] bg-white px-2.5 py-0.5 text-[10px] font-semibold">
                  {kpis.total_beds} beds
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#686A63]">
              <span>Active portfolio</span>
              <Link to="/owner/inventory" className="text-[#141513]">
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <StatTile
            label="Occupied Beds"
            value={String(kpis.occupied_beds)}
            hint={`of ${kpis.total_beds} total`}
            delta={`${kpis.occupancy_rate.toFixed(1)}%`}
            accent="sage"
          />
          <StatTile
            label="Collected MTD"
            value={collectedCompact}
            hint={`of ${formatINR(kpis.expected_monthly_revenue)}`}
            delta={`${kpis.collection_rate.toFixed(1)}%`}
            accent="sage"
          />
          <StatTile
            label="Overdue Dues"
            value={overdueCompact}
            hint="Active & notice tenancies"
            delta={Number(kpis.overdue_amount) > 0 ? "check" : "clear"}
            accent={Number(kpis.overdue_amount) > 0 ? "terracotta" : "sage"}
          />
          <StatTile
            label="Open Tickets"
            value={String(kpis.open_complaints).padStart(2, "0")}
            hint={`${kpis.notice_period_beds} notice exits`}
            delta={`${kpis.maintenance_beds} maint`}
            accent={kpis.open_complaints > 0 ? "amber" : "sage"}
          />
        </section>
      )}

      {/* Row 2: Atmospheric Bento Grid */}
      {kpis && (
        <section className="grid gap-3.5 lg:grid-cols-12">
          {/* Card 1: Warm Amber Occupancy Utilization */}
          <div className="signal-grad-amber flex min-h-[310px] flex-col justify-between rounded-[24px] p-6 lg:col-span-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/85">
                  OCCUPANCY SIGNAL
                </p>
                <h2 className="mt-1 text-xl font-bold">Portfolio Bed Utilization</h2>
                <p className="mt-1 text-xs text-white/90">
                  {kpis.vacant_beds} vacant beds · {kpis.notice_period_beds} notice exits in 30d
                </p>
              </div>
              <span className="rounded-full border border-white/30 bg-white/20 px-3 py-1 text-[11px] font-semibold">
                {kpis.occupancy_rate >= 80 ? "Healthy" : "Watch"}
              </span>
            </div>

            <div className="my-4 flex items-baseline gap-2">
              <span className="font-dot text-6xl">{kpis.occupancy_rate.toFixed(1)}</span>
              <span className="text-sm font-semibold">% occupied</span>
            </div>

            <div>
              <div className="mb-2 flex justify-between text-[11px] font-semibold text-white/90">
                <span>│ Live Utilization</span>
                <span>Target 90%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/25">
                <div
                  className="h-full rounded-full bg-white"
                  style={{ width: `${Math.min(100, kpis.occupancy_rate)}%` }}
                />
              </div>
              <div className="mt-2.5 flex justify-between text-[10px] text-white/85">
                <span>0%</span>
                <span>{kpis.occupied_beds} / {kpis.total_beds} beds</span>
                <span>100%</span>
              </div>
            </div>
          </div>

          {/* Card 2: Smoky Slate Collection Velocity */}
          <div className="signal-grad-slate flex min-h-[310px] flex-col justify-between rounded-[24px] p-6 lg:col-span-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/85">
                  COLLECTION VELOCITY
                </p>
                <h2 className="mt-1 text-xl font-bold">Rent Settled MTD</h2>
                <p className="mt-1 text-xs text-white/90">
                  Razorpay HMAC &amp; verified offline receipts
                </p>
              </div>
              <Link
                to="/owner/payments"
                className="rounded-full border border-white/30 bg-white/20 p-2 transition hover:bg-white/30"
                aria-label="Open payments"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="flex items-baseline justify-between">
              <div className="flex items-baseline gap-1.5">
                <span className="font-dot text-5xl">{kpis.collection_rate.toFixed(1)}</span>
                <span className="text-sm font-semibold">%</span>
              </div>
              <span className="text-sm font-semibold text-[#D8F567]">
                {kpis.collection_rate >= 85 ? "On Track" : "Follow Up"}
              </span>
            </div>

            <div>
              <svg width="100%" height="58" viewBox="0 0 320 58" className="overflow-visible">
                <path
                  d="M4 44 Q62 18 122 36 T240 24 T316 14"
                  fill="none"
                  stroke="rgba(255,255,255,0.45)"
                  strokeWidth="1.8"
                />
                <path
                  d="M4 34 Q78 50 156 26 T268 32 T316 12"
                  fill="none"
                  stroke="#D8F567"
                  strokeWidth="2.4"
                />
                <circle cx="316" cy="12" r="4" fill="#D8F567" />
              </svg>
              <div className="mt-2 flex justify-between text-[11px] text-white/85">
                <span>{trend.length}-month trend tracked</span>
                <span className="font-mono">{formatINR(kpis.collected_revenue)}</span>
              </div>
            </div>
          </div>

          {/* Column 3: Stacked AI Copilot Card + Rose Risk Card */}
          <div className="flex flex-col gap-3.5 lg:col-span-4">
            <Link
              to="/owner/ai"
              className="flex flex-1 flex-col justify-between rounded-[24px] border border-[#E3E1D8] bg-[#FAF9F6] p-5 transition hover:border-[#141513]"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#141513]">AI SQL Copilot</h3>
                  <p className="mt-0.5 text-xs text-[#686A63]">
                    Query live vacancies &amp; room risks
                  </p>
                </div>
                <div className="rounded-xl bg-[#F2F1EC] p-2 text-[#141513]">
                  <Bot className="h-4 w-4" />
                </div>
              </div>
              <div className="my-3 rounded-xl bg-[#F2F1EC] px-3.5 py-2.5 text-xs text-[#141513]">
                &ldquo;Which areas have upcoming vacancies in 30 days?&rdquo;
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#686A63]">Read-only Postgres</span>
                <span className="font-bold text-[#141513]">Open Copilot →</span>
              </div>
            </Link>

            <Link
              to="/owner/alerts"
              className="signal-grad-rose flex flex-1 flex-col justify-between rounded-[24px] p-5 transition hover:opacity-95"
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-bold">Early-Warning Risks</span>
                <span className="rounded-full border border-white/30 bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold">
                  ● {riskCount} Active
                </span>
              </div>
              <p className="my-2 line-clamp-2 text-xs leading-relaxed text-white/95">
                {topRisk
                  ? topRisk.reason
                  : "No active risk alerts right now. Run scoring in Risk Centre anytime."}
              </p>
              <div className="flex items-baseline justify-between">
                <span className="text-[11px] text-white/85">
                  {topRisk ? `${topRisk.risk_type.toUpperCase()} · ${topRisk.urgency}` : "All clear"}
                </span>
                <span className="font-dot text-2xl">
                  {topRisk ? `${topRisk.score}/100` : "00/100"}
                </span>
              </div>
            </Link>
          </div>
        </section>
      )}

      {/* Row 3: Properties Signal List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#141513]">Active Properties</h2>
          <Link
            to="/owner/inventory"
            className="text-xs font-semibold text-[#141513] underline"
          >
            Open Spatial Bed Matrix →
          </Link>
        </div>

        {!portfolio || portfolio.properties.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-6 w-6" />}
            title="Add Your First PG Property"
            description="Create a PG property, add rooms and beds, and start tracking live occupancy."
            action={
              <Link
                to="/owner/inventory"
                className="inline-flex rounded-full bg-[#141513] px-5 py-2.5 text-xs font-semibold text-white"
              >
                Open Inventory
              </Link>
            }
          />
        ) : (
          <div className="grid gap-3.5 md:grid-cols-3">
            {portfolio.properties.map((prop) => (
              <div
                key={prop.property_id}
                className="rounded-[20px] border border-[#E3E1D8] bg-[#FAF9F6] p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-[#141513]">{prop.name}</h3>
                    <p className="text-xs text-[#686A63]">{prop.area}</p>
                  </div>
                  <span className="rounded-full border border-[#CDE5AF] bg-[#EEF7E2] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#2F5B12]">
                    {prop.occupancy_rate.toFixed(0)}%
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-[#F2F1EC] p-3 text-xs">
                  <div>
                    <span className="text-[#686A63]">Beds</span>
                    <p className="font-mono font-bold text-[#141513]">
                      {prop.occupied_beds}/{prop.total_beds}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#686A63]">Collected</span>
                    <p className="font-mono font-bold text-[#2F5B12] tabular-nums">
                      {formatINR(prop.collected_revenue)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#686A63]">Tickets</span>
                    <p className="font-mono font-bold text-[#9F2643]">{prop.open_complaints}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
