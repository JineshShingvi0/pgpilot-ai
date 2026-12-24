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
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#C85A32]">
            Automated Briefings
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-[#171A18]">Weekly Portfolio Reports</h1>
        </div>
        <button
          type="button"
          disabled={generating}
          onClick={() => void handleGenerate()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#C85A32] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#AE4A26] disabled:opacity-60"
        >
          <PlusCircle className="h-4 w-4" />
          <span>{generating ? "Generating..." : "Generate Report Now"}</span>
        </button>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <div className="rounded-2xl border border-[#E4DDD0] bg-[#FFFDF9] p-8 text-center text-sm text-[#6B7069]">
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
              className="rounded-xl bg-[#C85A32] px-4 py-2 text-xs font-semibold text-white"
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
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  detail?.id === r.id
                    ? "border-[#C85A32] bg-[#FDF2ED]"
                    : "border-[#E4DDD0] bg-[#FFFDF9] hover:border-[#C8BFB0]"
                }`}
              >
                <p className="font-mono text-xs font-bold text-[#171A18]">
                  {formatDate(r.week_start)} — {formatDate(r.week_end)}
                </p>
                <p className="mt-1 text-xs text-[#6B7069]">
                  Occupancy {r.occupancy_rate.toFixed(1)}% • Collection {r.collection_rate.toFixed(1)}%
                </p>
                <p className="mt-1 font-mono text-xs font-semibold text-[#1E7A56]">
                  Week Collected: {formatINR(r.collected_amount)}
                </p>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8">
            {detail && (
              <div className="space-y-5 rounded-3xl border border-[#E4DDD0] bg-[#FFFDF9] p-6">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#C85A32]">
                    {formatDate(detail.week_start)} → {formatDate(detail.week_end)}
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-[#171A18]">Executive Summary</h2>
                  <p className="mt-2 rounded-2xl bg-[#F6F3EC] p-4 text-sm leading-relaxed text-[#171A18]">
                    {detail.executive_summary}
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-[#E4DDD0] p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B7069]">
                      Occupancy
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#171A18]">
                      {detail.summary.occupancy.occupancy_rate.toFixed(1)}%
                    </p>
                    <p className="mt-1 text-xs text-[#6B7069]">
                      +{detail.summary.occupancy.move_ins} in / -{detail.summary.occupancy.move_outs} out
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#E4DDD0] p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B7069]">
                      Week Collected
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#1E7A56]">
                      {formatINR(detail.summary.collections.collected_this_week)}
                    </p>
                    <p className="mt-1 text-xs text-[#6B7069]">
                      Overdue: {formatINR(detail.summary.collections.overdue_total)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#E4DDD0] p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B7069]">
                      Complaints
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#C85A32]">
                      {detail.summary.complaints.currently_open} open
                    </p>
                    <p className="mt-1 text-xs text-[#6B7069]">
                      {detail.summary.complaints.opened_this_week} opened /{" "}
                      {detail.summary.complaints.resolved_this_week} resolved
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-[#171A18]">Top Risks Highlighted</h3>
                  {detail.summary.top_risks.length === 0 ? (
                    <p className="mt-2 text-xs text-[#6B7069]">No active risks in this period.</p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {detail.summary.top_risks.map((risk, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-[#E4DDD0] bg-[#FBF9F4] p-3.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <StatusBadge value={risk.urgency} />
                            <span className="font-bold uppercase text-[#C85A32]">
                              {risk.risk_type}
                            </span>
                          </div>
                          <p className="mt-1 font-medium text-[#171A18]">{risk.reason}</p>
                          <p className="mt-1 text-[#1E7A56]">{risk.recommended_action}</p>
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
