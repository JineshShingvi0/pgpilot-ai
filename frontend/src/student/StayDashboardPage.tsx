import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, BedDouble, CalendarClock, CreditCard, MapPin, Shield, Wrench } from "lucide-react";
import { Link } from "react-router-dom";

import { ApiError, apiRequest } from "../shared/api";
import type {
  ComplaintOut,
  MyTenanciesResponse,
  PaginatedResponse,
  RentLedgerOut,
} from "../shared/types";
import {
  EmptyState,
  SlideDrawer,
  StatTile,
  StatusBadge,
  ToastBanner,
  formatDate,
  formatINR,
} from "../shared/ui";

export function StayDashboardPage() {
  const [data, setData] = useState<MyTenanciesResponse | null>(null);
  const [openLedgers, setOpenLedgers] = useState<RentLedgerOut[]>([]);
  const [openComplaints, setOpenComplaints] = useState<ComplaintOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [moveOutDate, setMoveOutDate] = useState("");
  const [noticeReason, setNoticeReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [tenRes, ledRes, cmpRes] = await Promise.all([
        apiRequest<MyTenanciesResponse>("/api/tenancies/my"),
        apiRequest<PaginatedResponse<RentLedgerOut>>("/api/rent-ledger?limit=20"),
        apiRequest<PaginatedResponse<ComplaintOut>>("/api/complaints?limit=10"),
      ]);
      setData(tenRes);
      setOpenLedgers(ledRes.items.filter((i) => i.status !== "paid" && i.status !== "waived"));
      setOpenComplaints(cmpRes.items.filter((c) => c.status !== "resolved"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load stay profile");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleNoticeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!data?.active_tenancy) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest(`/api/tenancies/${data.active_tenancy.id}/notice`, {
        method: "POST",
        body: {
          expected_move_out_date: moveOutDate,
          reason: noticeReason.trim() || null,
        },
      });
      setNoticeOpen(false);
      setToast("Move-out notice submitted successfully.");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit notice");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-3xl border border-[#E4DDD0] bg-[#FFFDF9] p-10 text-center text-sm text-[#6B7069]">
        Loading your Resident Pass...
      </div>
    );
  }

  const active = data?.active_tenancy ?? null;
  const totalDue = openLedgers.reduce((acc, item) => acc + Number(item.balance_due), 0);

  return (
    <div className="space-y-6">
      <ToastBanner message={error} onDismiss={() => setError(null)} />
      <ToastBanner message={toast} kind="success" onDismiss={() => setToast(null)} />

      {!active ? (
        <EmptyState
          icon={<BedDouble className="h-6 w-6" />}
          title="No Active Bed Assignment Yet"
          description="Once your PG owner completes your guided move-in using your registered email or phone, your Digital Resident Pass, rent ledger, and maintenance tracker will appear here."
        />
      ) : (
        <>
          {/* Tactile Digital Resident Pass */}
          <section className="relative overflow-hidden rounded-3xl border border-[#D9D0C1] bg-[#18202C] p-6 text-[#F6F3EC] shadow-xl sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#E37C54]">
                  <Shield className="h-3.5 w-3.5" />
                  <span>Digital Resident Pass</span>
                </div>
                <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">
                  {active.property_name}
                </h1>
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-[#B7C1CE]">
                  <MapPin className="h-3.5 w-3.5 text-[#E37C54]" />
                  <span>{active.property_area ?? "Registered PG"}</span>
                </p>
              </div>
              <StatusBadge value={active.status} />
            </div>

            <div className="mt-7 grid gap-4 rounded-2xl border border-white/10 bg-white/[0.05] p-4 sm:grid-cols-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#9BA7B6]">Room & Bed</p>
                <p className="mt-1 font-mono text-lg font-bold text-white">
                  Room {active.room_number} • Bed {active.bed_label}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#9BA7B6]">Monthly Rent</p>
                <p className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                  {formatINR(active.monthly_rent)}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#9BA7B6]">
                  Security Deposit
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                  {formatINR(active.security_deposit_amount)}
                </p>
                <p className="text-[11px] capitalize text-[#9BA7B6]">
                  Status: {active.deposit_status.replace(/_/g, " ")}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#9BA7B6]">Move-In Date</p>
                <p className="mt-1 text-base font-semibold text-white">
                  {formatDate(active.move_in_date)}
                </p>
                <p className="text-[11px] text-[#9BA7B6]">
                  Due Day: {active.billing_cycle_day}th monthly
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              {active.expected_move_out_date ? (
                <div className="inline-flex items-center gap-2 rounded-xl border border-[#F4D9A6]/40 bg-[#F4D9A6]/15 px-3.5 py-2 text-xs font-medium text-[#FCE5B9]">
                  <CalendarClock className="h-4 w-4" />
                  <span>Scheduled Move-Out: {formatDate(active.expected_move_out_date)}</span>
                </div>
              ) : (
                <span className="text-xs text-[#9BA7B6]">
                  Need to vacate? Give advance move-out notice in one step.
                </span>
              )}

              <button
                type="button"
                onClick={() => setNoticeOpen(true)}
                className="rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#C85A32] hover:border-[#C85A32]"
              >
                {active.expected_move_out_date ? "Update Move-Out Notice" : "Submit Move-Out Notice"}
              </button>
            </div>
          </section>

          {/* Quick Metrics & Actions */}
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile
              label="Pending / Overdue Dues"
              value={formatINR(totalDue)}
              hint={`${openLedgers.length} open invoice(s)`}
              accent={totalDue > 0 ? "terracotta" : "sage"}
            />
            <StatTile
              label="Open Maintenance Tickets"
              value={String(openComplaints.length)}
              hint="Tracked live with technician ETA"
              accent={openComplaints.length > 0 ? "amber" : "sage"}
            />
            <StatTile
              label="Billing Cycle Day"
              value={`${active.billing_cycle_day}th`}
              hint="Monthly rent auto-generated"
            />
          </div>

          {/* Action Cards */}
          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-[#E4DDD0] bg-[#FFFDF9] p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#171A18]">Upcoming Payments</h2>
                <Link
                  to="/student/payments"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#C85A32] hover:underline"
                >
                  <span>Pay or View Receipts</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="mt-4 space-y-3">
                {openLedgers.length === 0 ? (
                  <p className="rounded-xl bg-[#E7F4ED] px-4 py-3 text-xs font-medium text-[#156243]">
                    All rent & deposit invoices are fully settled.
                  </p>
                ) : (
                  openLedgers.slice(0, 3).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-xl border border-[#EAE3D7] bg-[#FBF9F4] px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold capitalize text-[#171A18]">
                          {item.charge_type.replace(/_/g, " ")}
                        </p>
                        <p className="text-xs text-[#6B7069]">Due {formatDate(item.due_date)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-sm font-bold text-[#171A18] tabular-nums">
                          {formatINR(item.balance_due)}
                        </p>
                        <StatusBadge value={item.status} />
                      </div>
                    </div>
                  ))
                )}
              </div>
              <Link
                to="/student/payments"
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#171A18] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#C85A32]"
              >
                <CreditCard className="h-4 w-4" />
                <span>Go to Rent & Payments</span>
              </Link>
            </div>

            <div className="rounded-2xl border border-[#E4DDD0] bg-[#FFFDF9] p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#171A18]">Recent Complaints</h2>
                <Link
                  to="/student/complaints"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#C85A32] hover:underline"
                >
                  <span>All Tickets</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="mt-4 space-y-3">
                {openComplaints.length === 0 ? (
                  <p className="rounded-xl bg-[#F6F3EC] px-4 py-3 text-xs text-[#6B7069]">
                    No active maintenance issues reported for your room.
                  </p>
                ) : (
                  openComplaints.slice(0, 3).map((cmp) => (
                    <div
                      key={cmp.id}
                      className="flex items-center justify-between rounded-xl border border-[#EAE3D7] bg-[#FBF9F4] px-4 py-3"
                    >
                      <div className="min-w-0 pr-3">
                        <p className="truncate text-sm font-semibold text-[#171A18]">{cmp.title}</p>
                        <p className="text-xs capitalize text-[#6B7069]">
                          {cmp.category} • {cmp.assigned_to_name ? `Assigned: ${cmp.assigned_to_name}` : "Awaiting assignment"}
                        </p>
                      </div>
                      <StatusBadge value={cmp.status} />
                    </div>
                  ))
                )}
              </div>
              <Link
                to="/student/complaints"
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#DDD5C7] bg-[#F6F3EC] px-4 py-2.5 text-xs font-semibold text-[#171A18] transition hover:bg-[#EAE3D7]"
              >
                <Wrench className="h-4 w-4" />
                <span>Report a Maintenance Issue</span>
              </Link>
            </div>
          </div>
        </>
      )}

      {/* Past Stays */}
      {data && data.past_tenancies.length > 0 && (
        <section className="rounded-2xl border border-[#E4DDD0] bg-[#FFFDF9] p-6">
          <h2 className="text-base font-bold text-[#171A18]">Past Stays</h2>
          <div className="mt-3 divide-y divide-[#EAE3D7]">
            {data.past_tenancies.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-semibold text-[#171A18]">
                    {t.property_name} — Room {t.room_number} Bed {t.bed_label}
                  </p>
                  <p className="text-xs text-[#6B7069]">
                    {formatDate(t.move_in_date)} → {formatDate(t.actual_move_out_date)}
                  </p>
                </div>
                <StatusBadge value={t.status} />
              </div>
            ))}
          </div>
        </section>
      )}

      <SlideDrawer
        open={noticeOpen}
        title="Submit Move-Out Notice"
        subtitle="Your expected move-out date helps your PG owner plan handover and deposit settlement."
        onClose={() => setNoticeOpen(false)}
      >
        <form onSubmit={handleNoticeSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#525852]">
              Expected Move-Out Date
            </label>
            <input
              type="date"
              required
              value={moveOutDate}
              onChange={(e) => setMoveOutDate(e.target.value)}
              className="w-full rounded-xl border border-[#DDD5C7] bg-[#FBF9F4] px-4 py-2.5 text-sm outline-none focus:border-[#C85A32]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#525852]">
              Reason (Optional)
            </label>
            <textarea
              rows={3}
              value={noticeReason}
              onChange={(e) => setNoticeReason(e.target.value)}
              placeholder="Internship completed, relocating, etc."
              className="w-full rounded-xl border border-[#DDD5C7] bg-[#FBF9F4] px-4 py-2.5 text-sm outline-none focus:border-[#C85A32]"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#C85A32] px-5 py-3 text-sm font-semibold text-white hover:bg-[#AE4A26] disabled:opacity-60"
          >
            {submitting ? "Submitting..." : "Confirm Move-Out Notice"}
          </button>
        </form>
      </SlideDrawer>
    </div>
  );
}
