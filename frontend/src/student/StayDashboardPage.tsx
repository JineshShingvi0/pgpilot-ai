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
      <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-10 text-center text-sm text-[#8A909E]">
        Loading your stay profile...
      </div>
    );
  }

  const active = data?.active_tenancy ?? null;
  const totalDue = openLedgers.reduce((acc, item) => acc + Number(item.balance_due), 0);

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2BE39B]">
            Resident Portal
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#F4F5F7] sm:text-4xl">
            Digital Resident Pass
          </h1>
          <p className="mt-1 text-xs text-[#8A909E]">
            Live bed allocation, online rent checkout, and maintenance queue.
          </p>
        </div>
      </section>

      <ToastBanner message={error} onDismiss={() => setError(null)} />
      <ToastBanner message={toast} kind="success" onDismiss={() => setToast(null)} />

      {!active ? (
        <EmptyState
          icon={<BedDouble className="h-6 w-6" />}
          title="No Active Bed Assignment Yet"
          description="Search PGs in your locality to compare rent, deposit, room sharing, and rent due dates, and send a booking request directly to an owner."
          action={
            <Link
              to="/student/discover"
              className="inline-flex items-center gap-2 rounded-full bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#090A0E] transition hover:bg-[#52F27A]"
            >
              <span>Search PGs by Locality</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
      ) : (
        <>
          {/* Resident Pass */}
          <section className="relative overflow-hidden rounded-2xl border border-white/[0.1] bg-[#11131A] p-6 sm:p-8">
            <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#8B7CFF]/15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-12 left-1/3 h-40 w-40 rounded-full bg-[#2BE39B]/10 blur-3xl" />

            <div className="relative flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#2BE39B]">
                  <Shield className="h-3.5 w-3.5" />
                  <span>Verified Allocation</span>
                </div>
                <h2 className="mt-2 text-2xl font-bold text-[#F4F5F7] sm:text-3xl">
                  {active.property_name}
                </h2>
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-[#8A909E]">
                  <MapPin className="h-3.5 w-3.5 text-[#8B7CFF]" />
                  <span>{active.property_area ?? "Registered PG"}</span>
                </p>
              </div>
              <StatusBadge value={active.status} />
            </div>

            <div className="relative mt-6 grid gap-3 sm:grid-cols-4">
              <div className="rounded-2xl bg-[#8B7CFF] p-4 text-[#090A0E]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#090A0E]/80">
                  Room &amp; Bed
                </p>
                <p className="font-mono mt-1 text-2xl font-extrabold">
                  R{active.room_number} · {active.bed_label}
                </p>
              </div>
              <div className="rounded-2xl bg-[#52F27A] p-4 text-[#090A0E]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#090A0E]/80">
                  Monthly Rent
                </p>
                <p className="font-mono mt-1 text-2xl font-extrabold tabular-nums">
                  {formatINR(active.monthly_rent)}
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#171A23] p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8A909E]">
                  Security Deposit
                </p>
                <p className="font-mono mt-1 text-xl font-bold text-[#F4F5F7] tabular-nums">
                  {formatINR(active.security_deposit_amount)}
                </p>
                <p className="mt-0.5 text-[11px] capitalize text-[#2BE39B]">
                  {active.deposit_status.replace(/_/g, " ")}
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#171A23] p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8A909E]">
                  Move-In Date
                </p>
                <p className="mt-1 text-base font-bold text-[#F4F5F7]">
                  {formatDate(active.move_in_date)}
                </p>
                <p className="mt-0.5 text-[11px] text-[#8A909E]">
                  Cycle: {active.billing_cycle_day}th monthly
                </p>
              </div>
            </div>

            <div className="relative mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
              {active.expected_move_out_date ? (
                <div className="inline-flex items-center gap-2 rounded-full border border-[#F7C547]/35 bg-[#F7C547]/15 px-4 py-1.5 text-xs font-semibold text-[#F7C547]">
                  <CalendarClock className="h-4 w-4" />
                  <span>Scheduled Move-Out: {formatDate(active.expected_move_out_date)}</span>
                </div>
              ) : (
                <span className="text-xs text-[#8A909E]">
                  Need to vacate? Schedule advance notice in one step.
                </span>
              )}

              <button
                type="button"
                onClick={() => setNoticeOpen(true)}
                className="rounded-full border border-white/[0.12] bg-[#171A23] px-5 py-2 text-xs font-semibold text-[#F4F5F7] transition hover:border-[#2BE39B] hover:text-[#2BE39B]"
              >
                {active.expected_move_out_date ? "Update Notice" : "Submit Move-Out Notice"}
              </button>
            </div>
          </section>

          <div className="grid gap-3.5 sm:grid-cols-3">
            <StatTile
              label="Pending / Overdue Dues"
              value={formatINR(totalDue)}
              hint={`${openLedgers.length} open invoice(s)`}
              accent={totalDue > 0 ? "terracotta" : "sage"}
            />
            <StatTile
              label="Open Tickets"
              value={String(openComplaints.length).padStart(2, "0")}
              hint="Tracked with technician ETA"
              accent={openComplaints.length > 0 ? "amber" : "sage"}
            />
            <StatTile
              label="Billing Cycle Day"
              value={`${active.billing_cycle_day}th`}
              hint="Monthly rent cycle"
              accent="violet"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#F4F5F7]">Upcoming Invoices</h2>
                <Link
                  to="/student/payments"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2BE39B] hover:underline"
                >
                  <span>Pay or View Receipts</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="mt-4 space-y-2.5">
                {openLedgers.length === 0 ? (
                  <p className="rounded-xl border border-[#2BE39B]/25 bg-[#2BE39B]/10 px-4 py-3 text-xs font-semibold text-[#2BE39B]">
                    All rent &amp; deposit invoices are settled.
                  </p>
                ) : (
                  openLedgers.slice(0, 3).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#171A23] px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold capitalize text-[#F4F5F7]">
                          {item.charge_type.replace(/_/g, " ")}
                        </p>
                        <p className="text-xs text-[#8A909E]">Due {formatDate(item.due_date)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-sm font-bold text-[#F4F5F7] tabular-nums">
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
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#090A0E] transition hover:bg-[#52F27A]"
              >
                <CreditCard className="h-4 w-4" />
                <span>Open Rent &amp; Razorpay Checkout</span>
              </Link>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#F4F5F7]">Active Complaints</h2>
                <Link
                  to="/student/complaints"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2BE39B] hover:underline"
                >
                  <span>All Tickets</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="mt-4 space-y-2.5">
                {openComplaints.length === 0 ? (
                  <p className="rounded-xl border border-white/[0.08] bg-[#171A23] px-4 py-3 text-xs text-[#8A909E]">
                    No active maintenance tickets right now.
                  </p>
                ) : (
                  openComplaints.slice(0, 3).map((cmp) => (
                    <div
                      key={cmp.id}
                      className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#171A23] px-4 py-3"
                    >
                      <div className="min-w-0 pr-3">
                        <p className="truncate text-sm font-semibold text-[#F4F5F7]">{cmp.title}</p>
                        <p className="text-xs capitalize text-[#8A909E]">
                          {cmp.category} •{" "}
                          {cmp.assigned_to_name ? cmp.assigned_to_name : "Awaiting assignment"}
                        </p>
                      </div>
                      <StatusBadge value={cmp.status} />
                    </div>
                  ))
                )}
              </div>
              <Link
                to="/student/complaints"
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/[0.1] bg-[#171A23] px-5 py-2.5 text-xs font-semibold text-[#F4F5F7] transition hover:border-white/25"
              >
                <Wrench className="h-4 w-4 text-[#8B7CFF]" />
                <span>Log Maintenance Ticket</span>
              </Link>
            </div>
          </div>
        </>
      )}

      {data && data.past_tenancies.length > 0 && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6">
          <h2 className="text-base font-bold text-[#F4F5F7]">Past Stays</h2>
          <div className="mt-3 divide-y divide-white/[0.06]">
            {data.past_tenancies.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-semibold text-[#F4F5F7]">
                    {t.property_name} — Room {t.room_number} Bed {t.bed_label}
                  </p>
                  <p className="text-xs text-[#8A909E]">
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
        subtitle="Helps your PG owner plan handover and deposit settlement."
        onClose={() => setNoticeOpen(false)}
      >
        <form onSubmit={handleNoticeSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#8A909E]">
              Expected Move-Out Date
            </label>
            <input
              type="date"
              required
              value={moveOutDate}
              onChange={(e) => setMoveOutDate(e.target.value)}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#8A909E]">
              Reason (Optional)
            </label>
            <textarea
              rows={3}
              value={noticeReason}
              onChange={(e) => setNoticeReason(e.target.value)}
              placeholder="Internship completed, relocating, etc."
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-sm text-[#F4F5F7] placeholder:text-[#8A909E] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#090A0E] transition hover:bg-[#52F27A] disabled:opacity-60"
          >
            {submitting ? "Submitting..." : "Confirm Move-Out Notice"}
          </button>
        </form>
      </SlideDrawer>
    </div>
  );
}
