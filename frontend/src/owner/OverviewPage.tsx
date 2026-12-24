import { useEffect, useState } from "react";
import { ArrowRight, Bot, Building2, TrendingUp } from "lucide-react";
import { Link } from "react-router-dom";

import { ApiError, apiRequest } from "../shared/api";
import type { PortfolioAnalyticsResponse, RevenueTrendPoint } from "../shared/types";
import { EmptyState, StatTile, ToastBanner, formatDate, formatINR } from "../shared/ui";

export function OverviewPage() {
  const [portfolio, setPortfolio] = useState<PortfolioAnalyticsResponse | null>(null);
  const [trend, setTrend] = useState<RevenueTrendPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [portRes, trendRes] = await Promise.all([
          apiRequest<PortfolioAnalyticsResponse>("/api/analytics/portfolio"),
          apiRequest<{ months: RevenueTrendPoint[] }>("/api/analytics/revenue-trend?months=6"),
        ]);
        if (!cancelled) {
          setPortfolio(portRes);
          setTrend(trendRes.months);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Unable to load portfolio analytics");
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
      <div className="rounded-3xl border border-[#E4DDD0] bg-[#FFFDF9] p-10 text-center text-sm text-[#6B7069]">
        Loading portfolio telemetry...
      </div>
    );
  }

  const kpis = portfolio?.kpis;
  const maxTrendVal = Math.max(
    1,
    ...trend.map((t) => Math.max(Number(t.expected_revenue), Number(t.collected_revenue)))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#C85A32]">
            Portfolio Command
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-[#171A18] sm:text-3xl">
            Operations Overview
          </h1>
          {portfolio && (
            <p className="mt-0.5 text-xs text-[#6B7069]">
              Billing Cycle: {formatDate(portfolio.billing_month)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/owner/ai"
            className="inline-flex items-center gap-2 rounded-xl border border-[#DDD5C7] bg-[#FFFDF9] px-4 py-2.5 text-xs font-semibold text-[#171A18] hover:bg-[#EAE3D7]"
          >
            <Bot className="h-4 w-4 text-[#C85A32]" />
            <span>Ask AI Copilot</span>
          </Link>
          <Link
            to="/owner/tenancies"
            className="inline-flex items-center gap-2 rounded-xl bg-[#171A18] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#C85A32]"
          >
            <span>Guided Move-In</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />

      {kpis && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            label="Portfolio Occupancy"
            value={`${kpis.occupancy_rate.toFixed(1)}%`}
            hint={`${kpis.occupied_beds}/${kpis.total_beds} beds • ${kpis.notice_period_beds} on notice`}
            accent="sage"
          />
          <StatTile
            label="Collected Revenue"
            value={formatINR(kpis.collected_revenue)}
            hint={`Of ${formatINR(kpis.expected_monthly_revenue)} (${kpis.collection_rate.toFixed(1)}%)`}
            accent="default"
          />
          <StatTile
            label="Overdue Dues"
            value={formatINR(kpis.overdue_amount)}
            hint="Across active & notice tenancies"
            accent={Number(kpis.overdue_amount) > 0 ? "terracotta" : "sage"}
          />
          <StatTile
            label="Open Complaints"
            value={String(kpis.open_complaints)}
            hint={`${kpis.maintenance_beds} bed(s) in maintenance`}
            accent={kpis.open_complaints > 0 ? "amber" : "sage"}
          />
        </div>
      )}

      {/* 6-Month Revenue Trend Architectural Bar Chart */}
      <section className="rounded-3xl border border-[#E4DDD0] bg-[#FFFDF9] p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#C85A32]" />
            <h2 className="text-base font-bold text-[#171A18]">6-Month Billing vs Collection</h2>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-semibold text-[#6B7069]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#DDD5C7]" /> Expected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#1E7A56]" /> Collected
            </span>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-6 items-end gap-3 sm:gap-5">
          {trend.map((pt) => {
            const expH = Math.max(8, Math.round((Number(pt.expected_revenue) / maxTrendVal) * 140));
            const colH = Math.max(6, Math.round((Number(pt.collected_revenue) / maxTrendVal) * 140));
            const label = new Date(pt.billing_month).toLocaleDateString("en-IN", {
              month: "short",
            });
            return (
              <div key={pt.billing_month} className="flex flex-col items-center gap-2">
                <div className="flex h-40 items-end gap-1.5">
                  <div
                    title={`Expected: ${formatINR(pt.expected_revenue)}`}
                    style={{ height: `${expH}px` }}
                    className="w-4 rounded-t-md bg-[#DDD5C7] sm:w-5"
                  />
                  <div
                    title={`Collected: ${formatINR(pt.collected_revenue)}`}
                    style={{ height: `${colH}px` }}
                    className="w-4 rounded-t-md bg-[#1E7A56] sm:w-5"
                  />
                </div>
                <span className="text-xs font-semibold text-[#171A18]">{label}</span>
                <span className="font-mono text-[10px] text-[#6B7069]">
                  {pt.collection_rate.toFixed(0)}%
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Per-Property Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#171A18]">Properties Breakdown</h2>
          <Link
            to="/owner/inventory"
            className="text-xs font-semibold text-[#C85A32] hover:underline"
          >
            Manage Rooms & Beds →
          </Link>
        </div>

        {!portfolio || portfolio.properties.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-6 w-6" />}
            title="Add Your First PG Property"
            description="Create a PG property, add rooms and beds, and start onboarding residents."
            action={
              <Link
                to="/owner/inventory"
                className="inline-flex rounded-xl bg-[#C85A32] px-4 py-2 text-xs font-semibold text-white"
              >
                Open Inventory
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {portfolio.properties.map((prop) => (
              <div
                key={prop.property_id}
                className="rounded-2xl border border-[#E4DDD0] bg-[#FFFDF9] p-5 transition hover:border-[#C8BFB0]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-[#171A18]">{prop.name}</h3>
                    <p className="text-xs text-[#6B7069]">{prop.area}</p>
                  </div>
                  <span className="rounded-full bg-[#E7F4ED] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#156243]">
                    {prop.occupancy_rate.toFixed(0)}% occ
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#F6F3EC] p-3 text-xs">
                  <div>
                    <span className="text-[#6B7069]">Beds</span>
                    <p className="font-mono font-bold text-[#171A18]">
                      {prop.occupied_beds}/{prop.total_beds}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#6B7069]">Collected</span>
                    <p className="font-mono font-bold text-[#1E7A56] tabular-nums">
                      {formatINR(prop.collected_revenue)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#6B7069]">Tickets</span>
                    <p className="font-mono font-bold text-[#C85A32]">{prop.open_complaints}</p>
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
