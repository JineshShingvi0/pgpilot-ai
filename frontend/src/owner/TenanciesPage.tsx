import { useEffect, useState, type FormEvent } from "react";
import { CalendarCheck, CheckCircle2, Inbox, LogOut, Plus, Search, UserCheck, XCircle } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import { ApiError, apiRequest, buildQuery } from "../shared/api";
import type {
  MoveOutConfirmResponse,
  MoveOutPreviewResponse,
  PaginatedResponse,
  PropertyDetailOut,
  PropertyOut,
  StayRequestOut,
  StudentLookupItem,
  TenancyOut,
} from "../shared/types";
import {
  EmptyState,
  SlideDrawer,
  StatusBadge,
  ToastBanner,
  formatDate,
  formatINR,
} from "../shared/ui";

interface VacantBedChoice {
  bedId: string;
  propertyId: string;
  roomType: string;
  label: string;
  rent: number;
}

export function TenanciesPage() {
  const [searchParams] = useSearchParams();
  const [tenancies, setTenancies] = useState<TenancyOut[]>([]);
  const [requests, setRequests] = useState<StayRequestOut[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Move-In Drawer State
  const [moveInOpen, setMoveInOpen] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [studentOptions, setStudentOptions] = useState<StudentLookupItem[]>([]);
  const [vacantBeds, setVacantBeds] = useState<VacantBedChoice[]>([]);
  const [moveInForm, setMoveInForm] = useState({
    student_id: "",
    bed_id: "",
    move_in_date: new Date().toISOString().slice(0, 10),
    monthly_rent: "12000",
    security_deposit_amount: "24000",
    billing_cycle_day: 5,
    deposit_already_collected: false,
    generate_first_month_rent: true,
    notes: "",
  });

  // Move-Out Settlement Drawer State
  const [moveOutTarget, setMoveOutTarget] = useState<TenancyOut | null>(null);
  const [preview, setPreview] = useState<MoveOutPreviewResponse | null>(null);
  const [moveOutForm, setMoveOutForm] = useState({
    actual_move_out_date: new Date().toISOString().slice(0, 10),
    damage_deduction: "0",
    other_deductions: "0",
    deduction_notes: "",
    mark_deposit_refunded: true,
  });

  async function loadTenancies(status = statusFilter) {
    setLoading(true);
    try {
      const [res, reqRes] = await Promise.all([
        apiRequest<PaginatedResponse<TenancyOut>>(
          `/api/tenancies${buildQuery({ status: status || undefined, limit: 50 })}`
        ),
        apiRequest<PaginatedResponse<StayRequestOut>>("/api/requests?status=pending&limit=30"),
      ]);
      setTenancies(res.items);
      setRequests(reqRes.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load tenancies");
    } finally {
      setLoading(false);
    }
  }

  async function loadVacantBeds(
    preselectBedId?: string | null,
    preferredPropId?: string | null,
    preferredRoomType?: string | null,
  ) {
    try {
      const props = await apiRequest<PaginatedResponse<PropertyOut>>("/api/properties?limit=50");
      const details = await Promise.all(
        props.items.map((p) => apiRequest<PropertyDetailOut>(`/api/properties/${p.id}`))
      );
      const choices: VacantBedChoice[] = [];
      for (const prop of details) {
        for (const room of prop.rooms) {
          for (const bed of room.beds) {
            if (bed.status === "vacant") {
              choices.push({
                bedId: bed.id,
                propertyId: prop.id,
                roomType: room.room_type,
                label: `${prop.name} — Room ${room.room_number} (${room.room_type}) Bed ${bed.bed_label} (${formatINR(
                  bed.effective_monthly_rent
                )})`,
                rent: Number(bed.effective_monthly_rent),
              });
            }
          }
        }
      }
      setVacantBeds(choices);
      const chosen =
        choices.find((c) => c.bedId === preselectBedId) ??
        choices.find(
          (c) =>
            (!preferredPropId || c.propertyId === preferredPropId) &&
            (!preferredRoomType || c.roomType === preferredRoomType)
        ) ??
        choices[0] ??
        null;
      if (chosen) {
        setMoveInForm((f) => ({
          ...f,
          bed_id: chosen.bedId,
          monthly_rent: String(chosen.rent),
          security_deposit_amount:
            f.security_deposit_amount || String(chosen.rent * 2),
        }));
      }
    } catch {
      // Handled gracefully if no properties exist yet
    }
  }

  async function handleApproveAndMoveIn(req: StayRequestOut) {
    setError(null);
    try {
      await apiRequest(`/api/requests/${req.id}/respond`, {
        method: "POST",
        body: { status: "approved", owner_response_note: "Approved for room allocation" },
      });
      setStudentOptions([
        {
          id: req.student_id,
          full_name: req.student_name,
          email: req.student_email ?? "",
          phone: req.student_phone ?? "",
          has_active_tenancy: false,
        },
      ]);
      setMoveInForm((f) => ({
        ...f,
        student_id: req.student_id,
        move_in_date: req.preferred_move_in_date,
        monthly_rent: String(req.monthly_rent_estimate ?? 12000),
        security_deposit_amount: String(req.security_deposit_amount),
        billing_cycle_day: req.rent_due_day,
        notes: req.student_notes ?? "",
      }));
      setMoveInOpen(true);
      await loadVacantBeds(null, req.property_id, req.preferred_room_type);
      await loadTenancies();
      setSuccess(`Approved request from ${req.student_name}. Complete bed assignment below.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not approve request");
    }
  }

  async function handleRejectRequest(requestId: string) {
    setError(null);
    try {
      await apiRequest(`/api/requests/${requestId}/respond`, {
        method: "POST",
        body: {
          status: "rejected",
          owner_response_note: "Requested room type is currently full.",
        },
      });
      setSuccess("Room request declined.");
      await loadTenancies();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update request");
    }
  }

  useEffect(() => {
    void loadTenancies("");
    const preBed = searchParams.get("moveInBed");
    if (preBed) {
      setMoveInOpen(true);
      void loadVacantBeds(preBed);
    }
  }, []);

  async function handleStudentLookup() {
    if (studentSearch.trim().length < 2) return;
    try {
      const res = await apiRequest<{ items: StudentLookupItem[] }>(
        `/api/students/lookup${buildQuery({ q: studentSearch.trim() })}`
      );
      setStudentOptions(res.items);
      const available = res.items.find((s) => !s.has_active_tenancy);
      if (available) {
        setMoveInForm((f) => ({ ...f, student_id: available.id }));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Student lookup failed");
    }
  }

  async function handleMoveInSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest("/api/tenancies/move-in", {
        method: "POST",
        body: {
          student_id: moveInForm.student_id,
          bed_id: moveInForm.bed_id,
          move_in_date: moveInForm.move_in_date,
          monthly_rent: Number(moveInForm.monthly_rent),
          security_deposit_amount: Number(moveInForm.security_deposit_amount),
          billing_cycle_day: Number(moveInForm.billing_cycle_day),
          deposit_already_collected: moveInForm.deposit_already_collected,
          generate_first_month_rent: moveInForm.generate_first_month_rent,
          notes: moveInForm.notes.trim() || null,
        },
      });
      setMoveInOpen(false);
      setSuccess("Student assigned to bed atomically and initial ledger created.");
      await loadTenancies();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Move-in failed");
    }
  }

  async function openMoveOut(tenancy: TenancyOut) {
    setMoveOutTarget(tenancy);
    setError(null);
    try {
      const prev = await apiRequest<MoveOutPreviewResponse>(
        `/api/tenancies/${tenancy.id}/move-out/preview`
      );
      setPreview(prev);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load settlement preview");
    }
  }

  async function handleConfirmMoveOut(e: FormEvent) {
    e.preventDefault();
    if (!moveOutTarget) return;
    setError(null);
    try {
      const res = await apiRequest<MoveOutConfirmResponse>(
        `/api/tenancies/${moveOutTarget.id}/move-out`,
        {
          method: "POST",
          body: {
            actual_move_out_date: moveOutForm.actual_move_out_date,
            damage_deduction: Number(moveOutForm.damage_deduction),
            other_deductions: Number(moveOutForm.other_deductions),
            deduction_notes: moveOutForm.deduction_notes.trim() || null,
            mark_deposit_refunded: moveOutForm.mark_deposit_refunded,
          },
        }
      );
      setMoveOutTarget(null);
      setPreview(null);
      setSuccess(
        `Move-out settled (Net Refundable: ${formatINR(res.settlement.net_refundable_amount)}) and bed released to vacant.`
      );
      await loadTenancies();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Move-out settlement failed");
    }
  }

  const netRefundLive = preview
    ? Number(preview.security_deposit_held) -
      Number(preview.unpaid_rent_total) -
      Number(moveOutForm.damage_deduction || 0) -
      Number(moveOutForm.other_deductions || 0)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A909E]">
            Resident Lifecycle
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[#F4F5F7]">
            Guided Move-In &amp; Move-Out
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setMoveInOpen(true);
            void loadVacantBeds();
          }}
          className="inline-flex items-center gap-2 rounded-full bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A]"
        >
          <Plus className="h-4 w-4" />
          <span>New Move-In</span>
        </button>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />
      <ToastBanner message={success} kind="success" onDismiss={() => setSuccess(null)} />

      {/* Incoming Student Room Requests */}
      {requests.length > 0 && (
        <section className="rounded-2xl border border-[#8B7CFF]/35 bg-[#11131A] p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-[#8B7CFF]" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#F4F5F7]">
                Incoming Student Room Requests ({requests.length})
              </h2>
            </div>
          </div>
          <div className="mt-3 space-y-2.5">
            {requests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#171A23] p-4"
              >
                <div>
                  <p className="font-bold text-[#F4F5F7]">
                    {req.student_name}{" "}
                    <span className="font-normal text-xs text-[#8A909E]">
                      ({req.student_email} · {req.student_phone})
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[#B4BAC6]">
                    {req.property_name} ({req.property_area}) •{" "}
                    <span className="capitalize font-semibold text-[#2BE39B]">
                      {req.preferred_room_type}
                    </span>{" "}
                    room ({req.occupants_count} occupant{req.occupants_count === 1 ? "" : "s"}) •
                    Move-in {formatDate(req.preferred_move_in_date)}
                  </p>
                  {req.student_notes && (
                    <p className="mt-1 text-xs text-[#8A909E]">Note: &ldquo;{req.student_notes}&rdquo;</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRejectRequest(req.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-[#11131A] px-3 py-1.5 text-xs font-semibold text-[#8A909E] hover:border-[#FF6A4D] hover:text-[#FF6A4D]"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Decline</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApproveAndMoveIn(req)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#2BE39B] px-3.5 py-1.5 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Approve &amp; Move In</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {[
          { val: "", label: "All" },
          { val: "active", label: "Active" },
          { val: "notice_period", label: "Notice Period" },
          { val: "moved_out", label: "Moved Out" },
        ].map((tab) => (
          <button
            key={tab.val}
            type="button"
            onClick={() => {
              setStatusFilter(tab.val);
              void loadTenancies(tab.val);
            }}
            className={`rounded-full border px-4 py-2 text-xs font-semibold transition ${
              statusFilter === tab.val
                ? "border-[#2BE39B] bg-[#2BE39B] text-[#090A0E]"
                : "border-white/[0.08] bg-[#11131A] text-[#8A909E]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-8 text-center text-sm text-[#8A909E]">
          Loading tenancies...
        </div>
      ) : tenancies.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck className="h-6 w-6" />}
          title="No Tenancies Yet"
          description="Use Guided Move-In to assign a registered student to any vacant bed."
        />
      ) : (
        <div className="space-y-3">
          {tenancies.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#11131A] p-5"
            >
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="text-base font-bold text-[#F4F5F7]">{t.student_name}</h3>
                  <StatusBadge value={t.status} />
                </div>
                <p className="mt-1 text-xs text-[#8A909E]">
                  {t.property_name} • Room {t.room_number} Bed {t.bed_label} • Moved in{" "}
                  {formatDate(t.move_in_date)}
                </p>
                {t.expected_move_out_date && (
                  <p className="mt-1 text-xs font-medium text-[#F7C547]">
                    Expected Exit: {formatDate(t.expected_move_out_date)}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="text-right">
                  <p className="font-mono text-sm font-bold text-[#F4F5F7] tabular-nums">
                    {formatINR(t.monthly_rent)}/mo
                  </p>
                  <p className="text-xs text-[#8A909E]">
                    Unpaid: <span className="font-mono font-semibold">{formatINR(t.unpaid_dues_total)}</span>
                  </p>
                </div>

                {(t.status === "active" || t.status === "notice_period") && (
                  <button
                    type="button"
                    onClick={() => void openMoveOut(t)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#171A23] px-3.5 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#2BE39B] hover:bg-[#FF6A4D]/15"
                  >
                    <LogOut className="h-3.5 w-3.5 text-[#2BE39B]" />
                    <span>Settle & Move Out</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Guided Move-In Drawer */}
      <SlideDrawer
        open={moveInOpen}
        title="Guided Student Move-In"
        subtitle="Atomically locks the bed, sets rent & deposit, and generates initial ledger entries."
        onClose={() => setMoveInOpen(false)}
      >
        <div className="space-y-4">
          {/* Step 1: Lookup Student */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#171A23] p-4">
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#B4BAC6]">
              1. Find Registered Student
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Search by name, email, or phone..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                className="flex-1 rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
              <button
                type="button"
                onClick={() => void handleStudentLookup()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2BE39B] px-3.5 py-2 text-xs font-bold text-[#090A0E]"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Lookup</span>
              </button>
            </div>
            {studentOptions.length > 0 && (
              <select
                value={moveInForm.student_id}
                onChange={(e) => setMoveInForm((f) => ({ ...f, student_id: e.target.value }))}
                className="mt-2.5 w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3 py-2 text-sm"
              >
                <option value="">Select student...</option>
                {studentOptions.map((s) => (
                  <option key={s.id} value={s.id} disabled={s.has_active_tenancy}>
                    {s.full_name} ({s.email}) {s.has_active_tenancy ? "— Already Active" : ""}
                  </option>
                ))}
              </select>
            )}
          </div>

          <form onSubmit={handleMoveInSubmit} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                2. Vacant Bed
              </label>
              <select
                required
                value={moveInForm.bed_id}
                onChange={(e) => {
                  const chosen = vacantBeds.find((b) => b.bedId === e.target.value);
                  setMoveInForm((f) => ({
                    ...f,
                    bed_id: e.target.value,
                    monthly_rent: chosen ? String(chosen.rent) : f.monthly_rent,
                  }));
                }}
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2.5 text-sm"
              >
                <option value="">Select vacant bed...</option>
                {vacantBeds.map((b) => (
                  <option key={b.bedId} value={b.bedId}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                  Move-In Date
                </label>
                <input
                  type="date"
                  required
                  value={moveInForm.move_in_date}
                  onChange={(e) => setMoveInForm((f) => ({ ...f, move_in_date: e.target.value }))}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                  Billing Day (1-28)
                </label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  required
                  value={moveInForm.billing_cycle_day}
                  onChange={(e) =>
                    setMoveInForm((f) => ({ ...f, billing_cycle_day: Number(e.target.value) }))
                  }
                  className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                  Monthly Rent (₹)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={moveInForm.monthly_rent}
                  onChange={(e) => setMoveInForm((f) => ({ ...f, monthly_rent: e.target.value }))}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                  Security Deposit (₹)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={moveInForm.security_deposit_amount}
                  onChange={(e) =>
                    setMoveInForm((f) => ({ ...f, security_deposit_amount: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 font-mono text-sm"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#B4BAC6]">
              <input
                type="checkbox"
                checked={moveInForm.deposit_already_collected}
                onChange={(e) =>
                  setMoveInForm((f) => ({ ...f, deposit_already_collected: e.target.checked }))
                }
              />
              <span>Security deposit already collected offline</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-[#B4BAC6]">
              <input
                type="checkbox"
                checked={moveInForm.generate_first_month_rent}
                onChange={(e) =>
                  setMoveInForm((f) => ({ ...f, generate_first_month_rent: e.target.checked }))
                }
              />
              <span>Auto-generate prorated first-month rent invoice</span>
            </label>

            <button
              type="submit"
              disabled={!moveInForm.student_id || !moveInForm.bed_id}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#090A0E] hover:bg-[#52F27A] disabled:opacity-50"
            >
              <UserCheck className="h-4 w-4" />
              <span>Complete Move-In</span>
            </button>
          </form>
        </div>
      </SlideDrawer>

      {/* Move-Out Settlement Drawer */}
      <SlideDrawer
        open={Boolean(moveOutTarget)}
        title={`Move-Out Settlement — ${moveOutTarget?.student_name ?? ""}`}
        subtitle="Finalizes deductions and atomically releases the bed back to vacant."
        onClose={() => {
          setMoveOutTarget(null);
          setPreview(null);
        }}
      >
        {preview && (
          <form onSubmit={handleConfirmMoveOut} className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-white/[0.08] bg-[#171A23] p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-[#8A909E]">Deposit Held</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatINR(preview.security_deposit_held)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8A909E]">Unpaid Rent / Dues</span>
                <span className="font-mono font-semibold text-[#FF6A4D] tabular-nums">
                  -{formatINR(preview.unpaid_rent_total)}
                </span>
              </div>
              <div className="flex justify-between border-t border-white/[0.1] pt-2 text-base font-bold">
                <span>Estimated Net Refundable</span>
                <span className="font-mono text-[#2BE39B] tabular-nums">
                  {formatINR(netRefundLive)}
                </span>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                Actual Move-Out Date
              </label>
              <input
                type="date"
                required
                value={moveOutForm.actual_move_out_date}
                onChange={(e) =>
                  setMoveOutForm((f) => ({ ...f, actual_move_out_date: e.target.value }))
                }
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                  Damage Deduction (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={moveOutForm.damage_deduction}
                  onChange={(e) =>
                    setMoveOutForm((f) => ({ ...f, damage_deduction: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                  Other Deductions (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={moveOutForm.other_deductions}
                  onChange={(e) =>
                    setMoveOutForm((f) => ({ ...f, other_deductions: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 font-mono text-sm"
                />
              </div>
            </div>

            <textarea
              rows={2}
              placeholder="Deduction notes (optional)"
              value={moveOutForm.deduction_notes}
              onChange={(e) =>
                setMoveOutForm((f) => ({ ...f, deduction_notes: e.target.value }))
              }
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3.5 py-2 text-sm"
            />

            <label className="flex items-center gap-2 text-xs text-[#B4BAC6]">
              <input
                type="checkbox"
                checked={moveOutForm.mark_deposit_refunded}
                onChange={(e) =>
                  setMoveOutForm((f) => ({ ...f, mark_deposit_refunded: e.target.checked }))
                }
              />
              <span>Mark deposit refunded immediately</span>
            </label>

            <button
              type="submit"
              className="w-full rounded-xl bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#090A0E] hover:bg-[#52F27A]"
            >
              Finalize Settlement & Release Bed
            </button>
          </form>
        )}
      </SlideDrawer>
    </div>
  );
}
