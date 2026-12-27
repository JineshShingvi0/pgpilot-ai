import { useEffect, useState } from "react";
import { FileSpreadsheet, PlusCircle } from "lucide-react";

import { ApiError, apiRequest } from "../shared/api";
import type {
  PaginatedResponse,
  WeeklyReportDetailOut,
  WeeklyReportSummaryOut,
} from "../shared/types";
import { EmptyState, StatusBadge, ToastBanner, formatDate, formatINR } from "../shared/ui";

export function ReportsPage() {
  const [reports, setReports] = useState<WeeklyReportSummaryOut[]>([]);
  const [detail, setDetail] = useState<WeeklyReportDetailOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadReports(selectId?: string) {
    setLoading(true);
    try {
      const res = await apiRequest<PaginatedResponse<WeeklyReportSummaryOut>>(
        "/api/reports/weekly?limit=20"
      );
      setReports(res.items);
      const targetId = selectId ?? res.items[0]?.id;
      if (targetId) {
        const d = await apiRequest<WeeklyReportDetailOut>(`/api/reports/weekly/${targetId}`);
        setDetail(d);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load weekly reports");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReports();
  }, []);

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    try {
      const created = await apiRequest<WeeklyReportDetailOut>("/api/reports/weekly/generate", {
        method: "POST",
      });
      await loadReports(created.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not generate weekly report");
    } finally {
      setGenerating(false);
    }
  }

  async function selectReport(id: string) {
    try {
      const d = await apiRequest<WeeklyReportDetailOut>(`/api/reports/weekly/${id}`);
      setDetail(d);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load report details");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A909E]">
            Automated Briefings
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[#F4F5F7]">Weekly Portfolio Reports</h1>
        </div>
        <button
          type="button"
          disabled={generating}
          onClick={() => void handleGenerate()}
          className="inline-flex items-center gap-2 rounded-full bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A] disabled:opacity-60"
        >
          <PlusCircle className="h-4 w-4" />
          <span>{generating ? "Generating..." : "Generate Report Now"}</span>
        </button>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-8 text-center text-sm text-[#8A909E]">
          Loading reports...
        </div>
      ) : reports.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet className="h-6 w-6" />}
          title="No Weekly Reports Yet"
          description="Weekly briefings are generated automatically every Monday, or you can generate one right now."
          action={
            <button
              type="button"
              onClick={() => void handleGenerate()}
              className="rounded-xl bg-[#2BE39B] px-4 py-2 text-xs font-bold text-[#090A0E]"
            >
              Generate Report
            </button>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-4">
            {reports.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => void selectReport(r.id)}
                className={`w-full rounded-[20px] border p-4 text-left transition ${
                  detail?.id === r.id
                    ? "border-[#2BE39B]/50 bg-[#171A23] text-[#F4F5F7]"
                    : "border-white/[0.08] bg-[#11131A] text-[#F4F5F7] hover:border-white/20"
                }`}
              >
                <p className="font-mono text-xs font-bold">
                  {formatDate(r.week_start)} — {formatDate(r.week_end)}
                </p>
                <p
                  className={`mt-1 text-xs ${
                    "text-[#8A909E]"
                  }`}
                >
                  Occupancy {r.occupancy_rate.toFixed(1)}% • Collection {r.collection_rate.toFixed(1)}%
                </p>
                <p
                  className={`mt-1 font-mono text-xs font-semibold ${
                    detail?.id === r.id ? "text-[#2BE39B]" : "text-[#2BE39B]"
                  }`}
                >
                  Week Collected: {formatINR(r.collected_amount)}
                </p>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8">
            {detail && (
              <div className="space-y-5 rounded-3xl border border-white/[0.08] bg-[#11131A] p-6">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#2BE39B]">
                    {formatDate(detail.week_start)} → {formatDate(detail.week_end)}
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-[#F4F5F7]">Executive Summary</h2>
                  <p className="mt-2 rounded-2xl bg-[#171A23] p-4 text-sm leading-relaxed text-[#F4F5F7]">
                    {detail.executive_summary}
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-white/[0.08] p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A909E]">
                      Occupancy
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#F4F5F7]">
                      {detail.summary.occupancy.occupancy_rate.toFixed(1)}%
                    </p>
                    <p className="mt-1 text-xs text-[#8A909E]">
                      +{detail.summary.occupancy.move_ins} in / -{detail.summary.occupancy.move_outs} out
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/[0.08] p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A909E]">
                      Week Collected
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#2BE39B]">
                      {formatINR(detail.summary.collections.collected_this_week)}
                    </p>
                    <p className="mt-1 text-xs text-[#8A909E]">
                      Overdue: {formatINR(detail.summary.collections.overdue_total)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/[0.08] p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A909E]">
                      Complaints
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#2BE39B]">
                      {detail.summary.complaints.currently_open} open
                    </p>
                    <p className="mt-1 text-xs text-[#8A909E]">
                      {detail.summary.complaints.opened_this_week} opened /{" "}
                      {detail.summary.complaints.resolved_this_week} resolved
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-[#F4F5F7]">Top Risks Highlighted</h3>
                  {detail.summary.top_risks.length === 0 ? (
                    <p className="mt-2 text-xs text-[#8A909E]">No active risks in this period.</p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {detail.summary.top_risks.map((risk, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <StatusBadge value={risk.urgency} />
                            <span className="font-bold uppercase text-[#2BE39B]">
                              {risk.risk_type}
                            </span>
                          </div>
                          <p className="mt-1 font-medium text-[#F4F5F7]">{risk.reason}</p>
                          <p className="mt-1 text-[#2BE39B]">{risk.recommended_action}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
