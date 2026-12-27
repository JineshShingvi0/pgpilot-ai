import { useEffect, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, RefreshCw } from "lucide-react";

import { ApiError, apiRequest, buildQuery } from "../shared/api";
import type { PaginatedResponse, RiskAlertOut } from "../shared/types";
import { EmptyState, StatusBadge, ToastBanner, formatDate } from "../shared/ui";

export function AlertsPage() {
  const [alerts, setAlerts] = useState<RiskAlertOut[]>([]);
  const [riskType, setRiskType] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function loadAlerts(rt = riskType, st = statusFilter) {
    setLoading(true);
    try {
      const res = await apiRequest<PaginatedResponse<RiskAlertOut>>(
        `/api/alerts${buildQuery({
          risk_type: rt || undefined,
          status: st || undefined,
          limit: 50,
        })}`
      );
      setAlerts(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load alerts");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAlerts("", "active");
  }, []);

  async function handleEvaluate() {
    setEvaluating(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{
        alerts_created: number;
        alerts_updated: number;
        active_alerts_total: number;
      }>("/api/alerts/evaluate", { method: "POST" });
      setSuccess(
        `Risk scoring finished: ${res.alerts_created} new, ${res.alerts_updated} updated (${res.active_alerts_total} active total).`
      );
      await loadAlerts();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Risk evaluation failed");
    } finally {
      setEvaluating(false);
    }
  }

  async function updateAlert(id: string, status: "acknowledged" | "resolved") {
    try {
      await apiRequest(`/api/alerts/${id}`, {
        method: "PATCH",
        body: { status },
      });
      await loadAlerts();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update alert");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A909E]">
            Early-Warning Signals
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[#F4F5F7]">Risk Action Centre</h1>
        </div>
        <button
          type="button"
          disabled={evaluating}
          onClick={() => void handleEvaluate()}
          className="inline-flex items-center gap-2 rounded-full bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${evaluating ? "animate-spin" : ""}`} />
          <span>{evaluating ? "Scoring Portfolio..." : "Evaluate Risks Now"}</span>
        </button>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />
      <ToastBanner message={success} kind="success" onDismiss={() => setSuccess(null)} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { val: "", label: "All Types" },
            { val: "vacancy", label: "Vacancy Risk" },
            { val: "payment", label: "Payment Risk" },
            { val: "maintenance", label: "Maintenance Risk" },
          ].map((t) => (
            <button
              key={t.val}
              type="button"
              onClick={() => {
                setRiskType(t.val);
                void loadAlerts(t.val, statusFilter);
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                riskType === t.val
                  ? "border-[#2BE39B] bg-[#FF6A4D]/15 text-[#2BE39B]"
                  : "border-white/[0.1] bg-[#11131A] text-[#B4BAC6]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5">
          {["active", "acknowledged", "resolved"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                void loadAlerts(riskType, st);
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold capitalize ${
                statusFilter === st
                  ? "border-[#2BE39B] bg-[#2BE39B] text-[#090A0E]"
                  : "border-white/[0.1] bg-[#11131A] text-[#B4BAC6]"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-8 text-center text-sm text-[#8A909E]">
          Loading risk alerts...
        </div>
      ) : alerts.length === 0 ? (
        <EmptyState
          icon={<AlertTriangle className="h-6 w-6" />}
          title="No Alerts in This View"
          description="Click 'Evaluate Risks Now' to run rule and statistical scoring across occupancy, overdue rent, and room complaints."
        />
      ) : (
        <div className="space-y-3">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-dot rounded-full bg-[#171A23] border border-white/[0.1] px-3 py-0.5 text-xs text-[#F4F5F7]">
                    {alert.score}/100
                  </span>
                  <StatusBadge value={alert.urgency} />
                  <span className="text-xs font-bold uppercase tracking-wider text-[#2BE39B]">
                    {alert.risk_type} Risk
                  </span>
                  <span className="text-xs text-[#8A909E]">• {alert.property_name}</span>
                </div>
                <span className="text-xs text-[#8A909E]">
                  Detected {formatDate(alert.detected_at)}
                </span>
              </div>

              <div className="mt-3 space-y-2">
                <p className="text-sm font-semibold text-[#F4F5F7]">{alert.reason}</p>
                <div className="rounded-xl border border-white/[0.08] bg-[#171A23] px-4 py-2.5 text-xs text-[#F4F5F7]">
                  <span className="font-bold uppercase tracking-wider text-[#2BE39B]">
                    Recommended Action:{" "}
                  </span>
                  <span>{alert.recommended_action}</span>
                </div>
              </div>

              {alert.status !== "resolved" && (
                <div className="mt-4 flex justify-end gap-2">
                  {alert.status === "active" && (
                    <button
                      type="button"
                      onClick={() => void updateAlert(alert.id, "acknowledged")}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-[#171A23] px-3 py-1.5 text-xs font-semibold text-[#F4F5F7] hover:bg-[#1E222E]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Acknowledge</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void updateAlert(alert.id, "resolved")}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#2BE39B] px-3.5 py-1.5 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Mark Resolved</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
