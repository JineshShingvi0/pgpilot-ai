import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BedDouble,
  Bot,
  Building2,
  CircleAlert,
  Wallet,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router-dom";


import { useAuth } from "../shared/auth";
import type {
  PortfolioAnalyticsResponse,
  RevenueTrendPoint,
  RiskAlertOut,
} from "../shared/types";
import {
  EmptyState,
  StatusBadge,
  ToastBanner,
  formatINR,
} from "../shared/ui";

function buildSplinePaths(points: number[]) {
  const width = 360;
  const height = 100;
  const padding = 14;

  if (points.length === 0) {
    return {
      line: `M 0 ${height - padding} L ${width} ${height - padding}`,
      area: `M 0 ${height - padding} L ${width} ${height - padding} L ${width} ${height} L 0 ${height} Z`,
      lastX: width,
      lastY: height - padding,
    };
  }

  const safe = points.length === 1 ? [points[0], points[0]] : points;
  const max = Math.max(...safe, 1);
  const min = Math.min(...safe, 0);
  const range = Math.max(max - min, 1);

  const coords = safe.map((value, index) => ({
    x: (index / (safe.length - 1)) * width,
    y: height - padding - ((value - min) / range) * (height - padding * 2),
  }));

  let line = `M ${coords[0].x} ${coords[0].y}`;

  for (let i = 1; i < coords.length; i += 1) {
    const previous = coords[i - 1];
    const current = coords[i];
    const middle = (previous.x + current.x) / 2;

    line += ` C ${middle} ${previous.y}, ${middle} ${current.y}, ${current.x} ${current.y}`;
  }

  const last = coords[coords.length - 1];
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;

  return { line, area, lastX: last.x, lastY: last.y };
}

function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "orange",
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ElementType;
  accent?: "orange" | "violet" | "green" | "red";
}) {
  const colors = {
    orange: "text-[#FF6A3D] bg-[#FF6A3D]/10 border-[#FF6A3D]/20",
    violet: "text-[#A99CFF] bg-[#8B7CFF]/10 border-[#8B7CFF]/20",
    green: "text-[#2BE39B] bg-[#2BE39B]/10 border-[#2BE39B]/20",
    red: "text-[#FF8A70] bg-[#FF6A3D]/10 border-[#FF6A3D]/20",
  };

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#11131A] p-5 transition duration-200 hover:border-white/[0.14]">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-[#8A909E]">{label}</p>
        <div className={`rounded-xl border p-2 ${colors[accent]}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-4 break-words font-display text-2xl font-bold tracking-tight text-[#F4F5F7]">
        {value}
      </p>
      <p className="mt-1 text-[11px] text-[#737987]">{hint}</p>
    </div>
  );
}

export function OverviewPage() {
  const { user } = useAuth();

  // DEMO DATA - frontend preview only
  const [error, setError] = useState<string | null>(null);

  const portfolio = {
    kpis: {
      total_properties: 4,
      total_beds: 240,
      occupied_beds: 198,
      vacant_beds: 42,
      occupancy_rate: 82.5,
      collected_revenue: 396000,
      expected_monthly_revenue: 480000,
      collection_rate: 82.5,
      notice_period_beds: 5,
      maintenance_beds: 3,
      overdue_amount: 42000,
      open_complaints: 7,
    },
    properties: [
      { property_id: "1", name: "The Urban Nest", area: "Kothrud, Pune", total_beds: 80, occupied_beds: 72, occupancy_rate: 90, collected_revenue: 144000, open_complaints: 2 },
      { property_id: "2", name: "Greenwood Residency", area: "Karve Nagar, Pune", total_beds: 60, occupied_beds: 48, occupancy_rate: 80, collected_revenue: 96000, open_complaints: 1 },
      { property_id: "3", name: "Skyline Living", area: "Shivajinagar, Pune", total_beds: 55, occupied_beds: 45, occupancy_rate: 81.8, collected_revenue: 90000, open_complaints: 3 },
      { property_id: "4", name: "Campus Heights", area: "FC Road, Pune", total_beds: 45, occupied_beds: 33, occupancy_rate: 73.3, collected_revenue: 66000, open_complaints: 1 },
    ],
  } as unknown as PortfolioAnalyticsResponse;

  const trend = [
    { billing_month: "Jul", collected_revenue: 310000, expected_revenue: 400000 },
    { billing_month: "Aug", collected_revenue: 345000, expected_revenue: 420000 },
    { billing_month: "Sep", collected_revenue: 370000, expected_revenue: 430000 },
    { billing_month: "Oct", collected_revenue: 355000, expected_revenue: 440000 },
    { billing_month: "Nov", collected_revenue: 385000, expected_revenue: 460000 },
    { billing_month: "Dec", collected_revenue: 396000, expected_revenue: 480000 },
  ] as unknown as RevenueTrendPoint[];

  const alerts = [
    { id: "1", risk_type: "Overdue rent", score: 92, urgency: "high", reason: "3 tenants have pending payments.", recommended_action: "Review outstanding rent and contact the tenants." },
    { id: "2", risk_type: "Maintenance", score: 68, urgency: "medium", reason: "A water supply issue has been reported.", recommended_action: "Assign the maintenance request for resolution." },
    { id: "3", risk_type: "Lease expiry", score: 54, urgency: "medium", reason: "2 tenancy agreements need attention.", recommended_action: "Review upcoming lease expiries." },
  ] as unknown as RiskAlertOut[];

  const riskCount = alerts.length;
  const kpis = portfolio.kpis;
  const collectedValues = trend.map((item) =>
    Number(item.collected_revenue),
  );
  const expectedValues = trend.map((item) =>
    Number(item.expected_revenue),
  );

  const revenueSpline = buildSplinePaths(
    collectedValues.length
      ? collectedValues
      : [Number(kpis?.collected_revenue ?? 0)],
  );

  const expectedSpline = buildSplinePaths(
    expectedValues.length
      ? expectedValues
      : [Number(kpis?.expected_monthly_revenue ?? 0)],
  );

  const sortedProps = [...(portfolio?.properties ?? [])].sort(
    (a, b) => b.total_beds - a.total_beds,
  );

  const topThreeProps = sortedProps.slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Dashboard heading */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-3 flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-[#2BE39B] shadow-[0_0_10px_#2BE39B]" />
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#2BE39B]">
              Owner Control Center
            </p>
          </div>

          <h1 className="font-display text-3xl font-bold tracking-tight text-[#F4F5F7] sm:text-4xl">
            Portfolio Overview
          </h1>

          <p className="mt-2 text-sm text-[#8A909E]">
            Welcome back, {user?.full_name}. Here's your operational snapshot.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#11131A] px-4 py-3">
          <div className="rounded-lg bg-[#FF6A3D]/10 p-2 text-[#FF6A3D]">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <p className="font-mono text-sm font-bold text-[#F4F5F7]">
              {kpis
                ? `${kpis.total_properties} Properties`
                : "0 Properties"}
            </p>
            <p className="text-[10px] text-[#8A909E]">
              {kpis?.total_beds ?? 0} total beds
            </p>
          </div>
        </div>
      </section>

      <ToastBanner message={error} onDismiss={() => setError(null)} />

      {/* Revenue and occupancy */}
      {kpis && (
        <section className="grid gap-4 xl:grid-cols-2">
          {/* Revenue card */}
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 sm:p-6">
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[#FF6A3D]/[0.07] blur-3xl" />

            <div className="relative flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-[#FF6A3D]/10 p-2 text-[#FF6A3D]">
                    <Wallet className="h-4 w-4" />
                  </div>
                  <p className="text-xs font-semibold text-[#8A909E]">
                    REVENUE PERFORMANCE
                  </p>
                </div>

                <p className="mt-5 font-display text-3xl font-bold tracking-tight text-[#F4F5F7] sm:text-4xl">
                  {formatINR(kpis.collected_revenue)}
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-[#2BE39B]/20 bg-[#2BE39B]/10 px-2.5 py-1 font-mono text-[10px] font-bold text-[#2BE39B]">
                    {kpis.collection_rate.toFixed(1)}% collected
                  </span>
                  <span className="text-xs text-[#737987]">
                    of {formatINR(kpis.expected_monthly_revenue)} expected
                  </span>
                </div>
              </div>

              <Link
                to="/owner/payments"
                aria-label="Open payments"
                className="rounded-xl border border-white/[0.08] bg-[#171A23] p-2.5 text-[#8A909E] transition hover:border-[#FF6A3D]/40 hover:text-[#FF6A3D]"
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="relative mt-7">
              <svg
                width="100%"
                height="110"
                viewBox="0 0 360 100"
                preserveAspectRatio="none"
                className="overflow-visible"
              >
                <defs>
                  <linearGradient
                    id="revenueFill"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop
                      offset="0%"
                      stopColor="#FF6A3D"
                      stopOpacity="0.28"
                    />
                    <stop
                      offset="100%"
                      stopColor="#FF6A3D"
                      stopOpacity="0"
                    />
                  </linearGradient>
                </defs>

                <path
                  d={revenueSpline.area}
                  fill="url(#revenueFill)"
                />

                <path
                  d={expectedSpline.line}
                  fill="none"
                  stroke="#555B69"
                  strokeWidth="1.5"
                  strokeDasharray="5 5"
                />

                <path
                  d={revenueSpline.line}
                  fill="none"
                  stroke="#FF6A3D"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />

                <circle
                  cx={revenueSpline.lastX}
                  cy={revenueSpline.lastY}
                  r="4"
                  fill="#FF6A3D"
                  stroke="#11131A"
                  strokeWidth="2"
                />
              </svg>

              <div className="mt-2 flex flex-wrap justify-between gap-2 text-[10px] text-[#737987]">
                <span>{trend.length}-month revenue trend</span>
                <span className="font-mono">
                  {trend[0]?.billing_month ?? ""} â€”{" "}
                  {trend[trend.length - 1]?.billing_month ?? ""}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap gap-4 border-t border-white/[0.07] pt-4 text-[10px] text-[#8A909E]">
                <span className="flex items-center gap-2">
                  <span className="h-1.5 w-4 rounded-full bg-[#FF6A3D]" />
                  Collected revenue
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-1.5 w-4 rounded-full bg-[#555B69]" />
                  Expected revenue
                </span>
              </div>
            </div>
          </div>

          {/* Occupancy card */}
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 sm:p-6">
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[#8B7CFF]/[0.08] blur-3xl" />

            <div className="relative flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-[#8B7CFF]/10 p-2 text-[#A99CFF]">
                    <BedDouble className="h-4 w-4" />
                  </div>
                  <p className="text-xs font-semibold text-[#8A909E]">
                    OCCUPANCY PERFORMANCE
                  </p>
                </div>

                <p className="mt-5 font-display text-3xl font-bold tracking-tight text-[#F4F5F7] sm:text-4xl">
                  {kpis.occupied_beds}
                  <span className="ml-2 text-lg font-medium text-[#737987]">
                    / {kpis.total_beds}
                  </span>
                </p>

                <p className="mt-2 text-xs text-[#8A909E]">
                  Beds currently occupied across your portfolio
                </p>
              </div>

              <Link
                to="/owner/inventory"
                aria-label="Open inventory"
                className="rounded-xl border border-white/[0.08] bg-[#171A23] p-2.5 text-[#8A909E] transition hover:border-[#8B7CFF]/40 hover:text-[#A99CFF]"
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="relative mt-8">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs text-[#8A909E]">
                  Portfolio utilization
                </span>
                <span className="font-mono text-sm font-bold text-[#A99CFF]">
                  {kpis.occupancy_rate.toFixed(1)}%
                </span>
              </div>

              <div className="h-3 overflow-hidden rounded-full bg-[#20232E]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#8B7CFF] to-[#B1A7FF] transition-all"
                  style={{
                    width: `${Math.min(100, Math.max(0, kpis.occupancy_rate))}%`,
                  }}
                />
              </div>

              <div className="mt-7 grid grid-cols-3 gap-2">
                {[
                  {
                    label: "Vacant",
                    value: kpis.vacant_beds,
                    color: "text-[#2BE39B]",
                  },
                  {
                    label: "Notice exits",
                    value: kpis.notice_period_beds,
                    color: "text-[#F7C547]",
                  },
                  {
                    label: "Maintenance",
                    value: kpis.maintenance_beds,
                    color: "text-[#FF8A70]",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-white/[0.06] bg-[#171A23] p-3"
                  >
                    <p className="text-[10px] text-[#737987]">
                      {item.label}
                    </p>
                    <p
                      className={`mt-2 font-mono text-xl font-bold ${item.color}`}
                    >
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Key metrics */}
      {kpis && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#F4F5F7]">
              Operational Metrics
            </h2>
            <span className="text-[10px] uppercase tracking-wider text-[#737987]">
              Live portfolio data
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Overdue Dues"
              value={formatINR(kpis.overdue_amount)}
              hint="Outstanding rent ledger"
              icon={Wallet}
              accent={Number(kpis.overdue_amount) > 0 ? "red" : "green"}
            />

            <MetricCard
              label="Expected Monthly"
              value={formatINR(kpis.expected_monthly_revenue)}
              hint="Full billing cycle target"
              icon={TrendingUp}
              accent="violet"
            />

            <MetricCard
              label="Open Complaints"
              value={String(kpis.open_complaints).padStart(2, "0")}
              hint="Pending resident issues"
              icon={CircleAlert}
              accent={kpis.open_complaints > 0 ? "orange" : "green"}
            />

            <MetricCard
              label="Active Risks"
              value={String(riskCount).padStart(2, "0")}
              hint="Requires operational attention"
              icon={ShieldAlert}
              accent={riskCount > 0 ? "red" : "green"}
            />
          </div>
        </section>
      )}

      {/* Properties and risk queue */}
      <section className="grid gap-4 xl:grid-cols-12">
        {/* Properties */}
        <div className="space-y-5 rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#F4F5F7]">
                Property Performance
              </h2>
              <p className="mt-1 text-xs text-[#737987]">
                Occupancy and collections across your properties
              </p>
            </div>

            <Link
              to="/owner/inventory"
              className="flex items-center gap-1.5 text-xs font-semibold text-[#FF6A3D] hover:text-[#FF906F]"
            >
              View inventory <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {!portfolio || portfolio.properties.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-6 w-6" />}
              title="Add Your First PG Property"
              description="Create a property, add rooms and beds, and start tracking occupancy and collections."
              action={
                <Link
                  to="/owner/inventory"
                  className="inline-flex rounded-xl bg-[#FF6A3D] px-5 py-2.5 text-xs font-bold text-[#090A0E] transition hover:bg-[#FF855F]"
                >
                  Open Inventory
                </Link>
              }
            />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {topThreeProps.map((prop, index) => (
                  <Link
                    key={prop.property_id}
                    to="/owner/inventory"
                    className="group relative overflow-hidden rounded-xl border border-white/[0.07] bg-[#171A23] p-4 transition hover:border-[#FF6A3D]/30"
                  >
                    <div
                      className={`absolute right-0 top-0 h-24 w-24 rounded-full blur-3xl ${
                        index === 0
                          ? "bg-[#FF6A3D]/10"
                          : index === 1
                            ? "bg-[#8B7CFF]/10"
                            : "bg-[#2BE39B]/10"
                      }`}
                    />

                    <div className="relative">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-[#8A909E]">
                          {prop.area}
                        </span>
                        <span className="rounded-full border border-[#2BE39B]/20 bg-[#2BE39B]/10 px-2 py-1 font-mono text-[10px] font-bold text-[#2BE39B]">
                          {prop.occupancy_rate.toFixed(0)}%
                        </span>
                      </div>

                      <h3 className="mt-5 truncate font-display text-base font-bold text-[#F4F5F7]">
                        {prop.name}
                      </h3>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-[#8A909E]">
                          {prop.occupied_beds}/{prop.total_beds} beds
                        </span>
                        <span className="font-mono font-semibold text-[#F4F5F7]">
                          {formatINR(prop.collected_revenue)}
                        </span>
                      </div>

                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#262A36]">
                        <div
                          className="h-full rounded-full bg-[#8B7CFF]"
                          style={{
                            width: `${Math.min(100, Math.max(0, prop.occupancy_rate))}%`,
                          }}
                        />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Link
                  to="/owner/payments"
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#FF6A3D]/20 bg-[#FF6A3D]/[0.06] p-4 transition hover:bg-[#FF6A3D]/10"
                >
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF8A70]">
                      Outstanding Dues
                    </p>
                    <p className="mt-2 font-display text-xl font-bold text-[#F4F5F7]">
                      {formatINR(kpis?.overdue_amount ?? 0)}
                    </p>
                    <p className="mt-1 text-[10px] text-[#8A909E]">
                      Open payment ledger
                    </p>
                  </div>
                  <ArrowUpRight className="h-5 w-5 text-[#FF6A3D]" />
                </Link>

                <Link
                  to="/owner/tenancies"
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#F7C547]/20 bg-[#F7C547]/[0.05] p-4 transition hover:bg-[#F7C547]/10"
                >
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#F7C547]">
                      Notice Period
                    </p>
                    <p className="mt-2 font-display text-xl font-bold text-[#F4F5F7]">
                      {kpis?.notice_period_beds ?? 0} beds
                    </p>
                    <p className="mt-1 text-[10px] text-[#8A909E]">
                      Residents in notice period
                    </p>
                  </div>
                  <ArrowUpRight className="h-5 w-5 text-[#F7C547]" />
                </Link>
              </div>

              {/* Full property list */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#F4F5F7]">
                    All Properties
                  </p>
                  <span className="font-mono text-[10px] text-[#737987]">
                    {sortedProps.length} listed
                  </span>
                </div>

                <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#0D0F15] px-4">
                  {sortedProps.map((prop) => (
                    <div
                      key={prop.property_id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#F4F5F7]">
                          {prop.name}
                        </p>
                        <p className="mt-1 text-[10px] text-[#737987]">
                          {prop.area}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 font-mono text-[10px]">
                        <span className="text-[#8A909E]">
                          {prop.occupied_beds}/{prop.total_beds}
                        </span>
                        <span className="text-[#2BE39B]">
                          {formatINR(prop.collected_revenue)}
                        </span>
                        <span className="text-[#FF8A70]">
                          {prop.open_complaints} tickets
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Risk queue */}
        <div className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 xl:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-[#FF6A3D]/10 p-2 text-[#FF8A70]">
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <h2 className="font-display text-base font-bold text-[#F4F5F7]">
                  Risk & Alerts
                </h2>
              </div>
              <p className="mt-2 text-xs text-[#737987]">
                Items that may need your attention
              </p>
            </div>

            <span className="rounded-full border border-[#FF6A3D]/20 bg-[#FF6A3D]/10 px-2.5 py-1 font-mono text-[10px] font-bold text-[#FF8A70]">
              {riskCount} Active
            </span>
          </div>

          <div className="my-5 flex-1">
            {alerts.length === 0 ? (
              <div className="flex h-full min-h-[200px] flex-col items-center justify-center rounded-xl border border-[#2BE39B]/15 bg-[#2BE39B]/[0.04] p-5 text-center">
                <div className="rounded-full bg-[#2BE39B]/10 p-3 text-[#2BE39B]">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-semibold text-[#F4F5F7]">
                  All clear
                </p>
                <p className="mt-1 max-w-[230px] text-xs leading-relaxed text-[#8A909E]">
                  No active risk alerts detected. Visit Risk Centre to review
                  your portfolio.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="rounded-xl border border-white/[0.07] bg-[#171A23] p-4 transition hover:border-white/[0.14]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#F7C547]">
                        {alert.risk_type}
                      </span>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#F4F5F7]">
                          {alert.score}/100
                        </span>
                        <StatusBadge value={alert.urgency} />
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-[#C8CBD3]">
                      {alert.reason}
                    </p>

                    <div className="mt-3 border-t border-white/[0.06] pt-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#737987]">
                        Recommended action
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#2BE39B]">
                        {alert.recommended_action}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-white/[0.07] pt-4">
            <Link
              to="/owner/alerts"
              className="flex items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-[#171A23] px-3 py-3 text-xs font-semibold text-[#F4F5F7] transition hover:border-[#FF6A3D]/30"
            >
              Risk Centre <ArrowRight className="h-3.5 w-3.5" />
            </Link>

            <Link
              to="/owner/ai"
              className="flex items-center justify-center gap-2 rounded-xl border border-[#8B7CFF]/20 bg-[#8B7CFF]/10 px-3 py-3 text-xs font-semibold text-[#B6ACFF] transition hover:bg-[#8B7CFF]/20"
            >
              <Bot className="h-3.5 w-3.5" />
              AI Copilot
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}




