import { useEffect, useState, type FormEvent } from "react";
import { History, Search, Wrench } from "lucide-react";

import { ApiError, apiRequest, buildQuery } from "../shared/api";
import type {
  ComplaintOut,
  ComplaintPriority,
  ComplaintStatus,
  ComplaintTimelineEventOut,
  PaginatedResponse,
  RoomComplaintHistoryResponse,
} from "../shared/types";
import { EmptyState, SlideDrawer, StatusBadge, ToastBanner, formatDate } from "../shared/ui";

export function ComplaintsPage() {
  const [items, setItems] = useState<ComplaintOut[]>([]);
  const [searchQ, setSearchQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<ComplaintOut | null>(null);
  const [editForm, setEditForm] = useState({
    status: "in_progress" as ComplaintStatus,
    priority: "medium" as ComplaintPriority,
    assigned_to_name: "",
    assigned_to_phone: "",
    resolution_notes: "",
  });
  const [timeline, setTimeline] = useState<ComplaintTimelineEventOut[]>([]);
  const [roomHistory, setRoomHistory] = useState<RoomComplaintHistoryResponse | null>(null);

  async function loadComplaints(status = statusFilter, q = searchQ) {
    setLoading(true);
    try {
      const res = await apiRequest<PaginatedResponse<ComplaintOut>>(
        `/api/complaints${buildQuery({
          status: status || undefined,
          q: q.trim() || undefined,
          limit: 50,
        })}`
      );
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load complaints");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadComplaints("", "");
  }, []);

  async function openEdit(cmp: ComplaintOut) {
    setEditTarget(cmp);
    setEditForm({
      status: cmp.status,
      priority: cmp.priority,
      assigned_to_name: cmp.assigned_to_name ?? "",
      assigned_to_phone: cmp.assigned_to_phone ?? "",
      resolution_notes: cmp.resolution_notes ?? "",
    });
    try {
      const evts = await apiRequest<ComplaintTimelineEventOut[]>(
        `/api/complaints/${cmp.id}/timeline`
      );
      setTimeline(evts);
    } catch {
      setTimeline([]);
    }
  }

  async function handleUpdate(e: FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setError(null);
    try {
      await apiRequest(`/api/complaints/${editTarget.id}`, {
        method: "PATCH",
        body: {
          status: editForm.status,
          priority: editForm.priority,
          assigned_to_name: editForm.assigned_to_name.trim() || null,
          assigned_to_phone: editForm.assigned_to_phone.trim() || null,
          resolution_notes: editForm.resolution_notes.trim() || null,
        },
      });
      setEditTarget(null);
      setSuccess("Complaint updated.");
      await loadComplaints();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Update failed");
    }
  }

  async function openRoomHistory(roomId: string) {
    try {
      const res = await apiRequest<RoomComplaintHistoryResponse>(
        `/api/rooms/${roomId}/complaints`
      );
      setRoomHistory(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load room history");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A909E]">
          Maintenance Signals
        </p>
        <h1 className="mt-1 text-3xl font-bold text-[#F4F5F7]">
          Complaints &amp; Per-Room History
        </h1>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />
      <ToastBanner message={success} kind="success" onDismiss={() => setSuccess(null)} />

      <div className="flex flex-wrap items-center gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadComplaints(statusFilter, searchQ);
          }}
          className="flex min-w-[260px] flex-1 gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8A909E]" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search complaints by keyword, category, or room..."
              className="w-full rounded-xl border border-white/[0.1] bg-[#11131A] py-2.5 pl-10 pr-4 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl border border-white/[0.1] bg-[#11131A] px-4 py-2 text-xs font-semibold"
          >
            Search
          </button>
        </form>

        <div className="flex gap-1.5">
          {[
            { val: "", label: "All" },
            { val: "open", label: "Open" },
            { val: "in_progress", label: "In Progress" },
            { val: "resolved", label: "Resolved" },
          ].map((tab) => (
            <button
              key={tab.val}
              type="button"
              onClick={() => {
                setStatusFilter(tab.val);
                void loadComplaints(tab.val, searchQ);
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                statusFilter === tab.val
                  ? "border-[#2BE39B] bg-[#2BE39B] text-[#090A0E]"
                  : "border-white/[0.1] bg-[#11131A] text-[#B4BAC6]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-8 text-center text-sm text-[#8A909E]">
          Loading complaints...
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Wrench className="h-6 w-6" />}
          title="No Matching Complaints"
          description="Your residents have no open maintenance issues matching these filters."
        />
      ) : (
        <div className="space-y-3">
          {items.map((cmp) => (
            <div
              key={cmp.id}
              className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#11131A] p-5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge value={cmp.status} />
                  <StatusBadge value={cmp.priority} />
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#8A909E]">
                    {cmp.category}
                  </span>
                  <span className="text-xs text-[#8A909E]">
                    • {cmp.property_name} Room {cmp.room_number}
                  </span>
                </div>
                <h3 className="mt-2 text-base font-bold text-[#F4F5F7]">{cmp.title}</h3>
                <p className="mt-1 text-sm text-[#B4BAC6]">{cmp.description}</p>
                <p className="mt-2 text-xs text-[#8A909E]">
                  Reported by <span className="font-semibold">{cmp.student_name}</span> on{" "}
                  {formatDate(cmp.created_at)}
                  {cmp.assigned_to_name ? ` • Assigned: ${cmp.assigned_to_name}` : ""}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void openRoomHistory(cmp.room_id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-[#171A23] px-3 py-2 text-xs font-semibold text-[#F4F5F7] hover:bg-[#1E222E]"
                >
                  <History className="h-3.5 w-3.5 text-[#2BE39B]" />
                  <span>Room History</span>
                </button>
                <button
                  type="button"
                  onClick={() => void openEdit(cmp)}
                  className="rounded-xl bg-[#2BE39B] px-3.5 py-2 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A]"
                >
                  Manage
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Manage Complaint Drawer */}
      <SlideDrawer
        open={Boolean(editTarget)}
        title={editTarget?.title ?? "Update Complaint"}
        subtitle={`${editTarget?.property_name ?? ""} • Room ${editTarget?.room_number ?? ""}`}
        onClose={() => setEditTarget(null)}
      >
        <form onSubmit={handleUpdate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">Status</label>
              <select
                value={editForm.status}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, status: e.target.value as ComplaintStatus }))
                }
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3 py-2 text-sm"
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">Priority</label>
              <select
                value={editForm.priority}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, priority: e.target.value as ComplaintPriority }))
                }
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3 py-2 text-sm"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Assigned Technician Name"
              value={editForm.assigned_to_name}
              onChange={(e) => setEditForm((f) => ({ ...f, assigned_to_name: e.target.value }))}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 text-sm"
            />
            <input
              type="tel"
              placeholder="Technician Phone (+91...)"
              value={editForm.assigned_to_phone}
              onChange={(e) => setEditForm((f) => ({ ...f, assigned_to_phone: e.target.value }))}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 text-sm"
            />
          </div>

          <textarea
            rows={3}
            placeholder="Resolution notes for resident..."
            value={editForm.resolution_notes}
            onChange={(e) => setEditForm((f) => ({ ...f, resolution_notes: e.target.value }))}
            className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 text-sm"
          />

          <button
            type="submit"
            className="w-full rounded-xl bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#090A0E] hover:bg-[#52F27A]"
          >
            Save Complaint Update
          </button>

          {timeline.length > 0 && (
            <div className="border-t border-white/[0.08] pt-4">
              <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#8A909E]">
                Audit Timeline
              </h4>
              <ol className="space-y-3 border-l-2 border-white/[0.08] pl-4">
                {timeline.map((evt, idx) => (
                  <li key={idx} className="text-xs">
                    <p className="font-semibold text-[#F4F5F7]">
                      {evt.action.replace(/_/g, " ")} ({evt.actor_role})
                    </p>
                    <p className="text-[#8A909E]">{formatDate(evt.occurred_at)}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </form>
      </SlideDrawer>

      {/* Per-Room Complaint History Drawer */}
      <SlideDrawer
        open={Boolean(roomHistory)}
        title={`Room ${roomHistory?.room_number ?? ""} Complaint History`}
        subtitle={roomHistory?.property_name}
        onClose={() => setRoomHistory(null)}
      >
        {roomHistory && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2 rounded-2xl bg-[#171A23] p-4 text-center text-xs sm:grid-cols-3">
              <div>
                <span className="text-[#8A909E]">Total</span>
                <p className="mt-0.5 font-mono text-lg font-bold">{roomHistory.total_complaints}</p>
              </div>
              <div>
                <span className="text-[#8A909E]">Open</span>
                <p className="mt-0.5 font-mono text-lg font-bold text-[#2BE39B]">
                  {roomHistory.open_complaints}
                </p>
              </div>
              <div>
                <span className="text-[#8A909E]">Top Issue</span>
                <p className="mt-0.5 font-bold capitalize">
                  {roomHistory.top_category ?? "—"}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {roomHistory.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#F4F5F7]">{item.title}</span>
                    <StatusBadge value={item.status} />
                  </div>
                  <p className="mt-1 text-[#B4BAC6]">{item.description}</p>
                  <p className="mt-1 text-[#8A909E]">
                    {item.category} • {formatDate(item.created_at)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </SlideDrawer>
    </div>
  );
}
