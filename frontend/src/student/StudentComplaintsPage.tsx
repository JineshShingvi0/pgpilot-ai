import { useEffect, useState, type FormEvent } from "react";
import { Droplets, Fan, History, Lock, Plus, Sparkles, Wifi, Wrench, Zap } from "lucide-react";

import { ApiError, apiRequest } from "../shared/api";
import type {
  ComplaintCategory,
  ComplaintOut,
  ComplaintPriority,
  ComplaintTimelineEventOut,
  PaginatedResponse,
} from "../shared/types";
import { EmptyState, SlideDrawer, StatusBadge, ToastBanner, formatDate } from "../shared/ui";

const CATEGORIES: { id: ComplaintCategory; label: string; icon: typeof Wrench }[] = [
  { id: "plumbing", label: "Plumbing", icon: Droplets },
  { id: "electrical", label: "Electrical", icon: Zap },
  { id: "wifi", label: "Wi-Fi", icon: Wifi },
  { id: "cleaning", label: "Cleaning", icon: Sparkles },
  { id: "appliance", label: "Appliance", icon: Fan },
  { id: "furniture", label: "Furniture", icon: Wrench },
  { id: "security", label: "Security", icon: Lock },
  { id: "other", label: "Other", icon: Plus },
];

export function StudentComplaintsPage() {
  const [items, setItems] = useState<ComplaintOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<ComplaintCategory>("plumbing");
  const [priority, setPriority] = useState<ComplaintPriority>("medium");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [selectedComplaint, setSelectedComplaint] = useState<ComplaintOut | null>(null);
  const [timeline, setTimeline] = useState<ComplaintTimelineEventOut[]>([]);

  async function loadComplaints() {
    setLoading(true);
    try {
      const res = await apiRequest<PaginatedResponse<ComplaintOut>>("/api/complaints?limit=50");
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load complaints");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadComplaints();
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiRequest<ComplaintOut>("/api/complaints", {
        method: "POST",
        body: {
          category,
          priority,
          title: title.trim(),
          description: description.trim(),
        },
      });
      setTitle("");
      setDescription("");
      setSuccess("Maintenance complaint submitted to your PG owner.");
      await loadComplaints();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit complaint");
    } finally {
      setSubmitting(false);
    }
  }

  async function openTimeline(cmp: ComplaintOut) {
    setSelectedComplaint(cmp);
    try {
      const events = await apiRequest<ComplaintTimelineEventOut[]>(
        `/api/complaints/${cmp.id}/timeline`
      );
      setTimeline(events);
    } catch {
      setTimeline([]);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: 1-Screen Visual Reporter */}
      <section className="rounded-[24px] border border-white/[0.08] bg-[#11131A] p-6 lg:col-span-5">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A909E]">
          Quick Signal Report
        </p>
        <h1 className="mt-1 text-2xl font-bold text-[#F4F5F7]">Log Maintenance Issue</h1>
        <p className="mt-1 text-xs text-[#8A909E]">
          Automatically routed to your assigned PG room and owner team.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <ToastBanner message={error} onDismiss={() => setError(null)} />
          <ToastBanner message={success} kind="success" onDismiss={() => setSuccess(null)} />

          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#B4BAC6]">
              Category
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`flex flex-col items-center justify-center gap-1 rounded-2xl border py-2.5 text-[11px] font-semibold transition ${
                      active
                        ? "border-[#2BE39B] bg-[#2BE39B] text-[#090A0E]"
                        : "border-white/[0.08] bg-[#171A23] text-[#8A909E] hover:border-white/25"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#B4BAC6]">
              Priority
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(["low", "medium", "high", "urgent"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriority(p)}
                  className={`rounded-xl border py-2 text-xs font-semibold capitalize transition ${
                    priority === p
                      ? "border-[#2BE39B] bg-[#2BE39B] text-[#090A0E]"
                      : "border-white/[0.08] bg-[#171A23] text-[#B4BAC6]"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#B4BAC6]">
              Issue Title
            </label>
            <input
              type="text"
              required
              minLength={4}
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Washroom tap leaking continuously"
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus:bg-[#1E222E]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#B4BAC6]">
              Details
            </label>
            <textarea
              rows={3}
              required
              minLength={8}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the issue and best time to visit..."
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus:bg-[#1E222E]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#090A0E] transition hover:bg-[#52F27A] disabled:opacity-60"
          >
            {submitting ? "Submitting..." : "Submit Complaint"}
          </button>
        </form>
      </section>

      {/* Right: Ticket Tracker */}
      <section className="space-y-4 lg:col-span-7">
        <h2 className="text-lg font-bold text-[#F4F5F7]">Your Maintenance Tickets</h2>
        {loading ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-8 text-center text-sm text-[#8A909E]">
            Loading tickets...
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Wrench className="h-6 w-6" />}
            title="No Complaints Submitted"
            description="Report any room, Wi-Fi, plumbing, or appliance issue using the form on the left."
          />
        ) : (
          <div className="space-y-3">
            {items.map((cmp) => (
              <div
                key={cmp.id}
                className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 transition hover:border-white/20"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge value={cmp.status} />
                      <StatusBadge value={cmp.priority} />
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#8A909E]">
                        {cmp.category}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-bold text-[#F4F5F7]">{cmp.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openTimeline(cmp)}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#171A23] px-3 py-1.5 text-xs font-semibold text-[#F4F5F7] hover:bg-[#1E222E]"
                  >
                    <History className="h-3.5 w-3.5 text-[#2BE39B]" />
                    <span>Activity</span>
                  </button>
                </div>

                <p className="mt-2 text-sm text-[#B4BAC6]">{cmp.description}</p>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-xs text-[#8A909E]">
                  <span>
                    {cmp.assigned_to_name
                      ? `Assigned to ${cmp.assigned_to_name}${cmp.assigned_to_phone ? ` (${cmp.assigned_to_phone})` : ""}`
                      : "Pending technician assignment"}
                  </span>
                  <span>Logged {formatDate(cmp.created_at)}</span>
                </div>
                {cmp.resolution_notes && (
                  <p className="mt-2 rounded-xl bg-[#171A23] px-3 py-2 text-xs text-[#F4F5F7]">
                    <span className="font-semibold">Owner Note:</span> {cmp.resolution_notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <SlideDrawer
        open={Boolean(selectedComplaint)}
        title={selectedComplaint?.title ?? "Ticket Activity"}
        subtitle="Real-time complaint audit trail"
        onClose={() => setSelectedComplaint(null)}
      >
        {timeline.length === 0 ? (
          <p className="text-sm text-[#8A909E]">No timeline events recorded yet.</p>
        ) : (
          <ol className="space-y-4 border-l-2 border-white/[0.08] pl-4">
            {timeline.map((evt, idx) => (
              <li key={idx} className="relative">
                <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-[#2BE39B]" />
                <p className="text-xs font-bold uppercase tracking-wider text-[#F4F5F7]">
                  {evt.action.replace(/_/g, " ")} ({evt.actor_role})
                </p>
                <p className="text-xs text-[#8A909E]">{formatDate(evt.occurred_at)}</p>
              </li>
            ))}
          </ol>
        )}
      </SlideDrawer>
    </div>
  );
}
