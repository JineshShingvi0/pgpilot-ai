import { useEffect, useState, type FormEvent } from "react";
import { CalendarPlus, CheckCircle2, IndianRupee, QrCode, Receipt, XCircle } from "lucide-react";

import { ReceiptModal } from "../shared/ReceiptModal";
import { ApiError, apiRequest, buildQuery } from "../shared/api";
import type {
  PaginatedResponse,
  PaymentConfirmResponse,
  PaymentOut,
  PropertyOut,
  ReceiptDetailOut,
  RentLedgerOut,
  UPISubmissionOut,
} from "../shared/types";
import {
  SlideDrawer,
  StatusBadge,
  ToastBanner,
  formatDate,
  formatINR,
} from "../shared/ui";

export function PaymentsPage() {
  const [ledgers, setLedgers] = useState<RentLedgerOut[]>([]);
  const [payments, setPayments] = useState<PaymentOut[]>([]);
  const [upiSubmissions, setUpiSubmissions] = useState<UPISubmissionOut[]>([]);
  const [properties, setProperties] = useState<PropertyOut[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [upiDrawerOpen, setUpiDrawerOpen] = useState(false);
  const [upiPropId, setUpiPropId] = useState("");
  const [upiIdInput, setUpiIdInput] = useState("");
  const [upiQrInput, setUpiQrInput] = useState("");
  const [upiSaving, setUpiSaving] = useState(false);

  const [manualLedger, setManualLedger] = useState<RentLedgerOut | null>(null);
  const [manualForm, setManualForm] = useState({
    amount: "",
    payment_method: "upi_manual" as "cash" | "upi_manual" | "bank_transfer",
    reference_number: "",
    notes: "",
  });
  const [activeReceipt, setActiveReceipt] = useState<ReceiptDetailOut | null>(null);

  async function loadAll(status = statusFilter) {
    setLoading(true);
    try {
      const [ledRes, payRes, upiRes, propRes] = await Promise.all([
        apiRequest<PaginatedResponse<RentLedgerOut>>(
          `/api/rent-ledger${buildQuery({ status: status || undefined, limit: 50 })}`
        ),
        apiRequest<PaginatedResponse<PaymentOut>>("/api/payments?limit=30"),
        apiRequest<PaginatedResponse<UPISubmissionOut>>(
          "/api/payments/upi-submissions?status=pending&limit=30"
        ),
        apiRequest<PaginatedResponse<PropertyOut>>("/api/properties?limit=50"),
      ]);
      setLedgers(ledRes.items);
      setPayments(payRes.items);
      setUpiSubmissions(upiRes.items);
      setProperties(propRes.items);
      if (propRes.items.length > 0 && !upiPropId) {
        const first = propRes.items[0];
        setUpiPropId(first.id);
        setUpiIdInput(first.upi_id ?? "");
        setUpiQrInput(first.upi_qr_image ?? "");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load rent ledger");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll("");
  }, []);

  async function handleGenerateMonthlyRent() {
    setError(null);
    setSuccess(null);
    const firstOfMonth = `${new Date().toISOString().slice(0, 7)}-01`;
    try {
      const res = await apiRequest<{
        billing_month: string;
        created_count: number;
        skipped_existing_count: number;
      }>("/api/rent-ledger/generate", {
        method: "POST",
        body: { billing_month: firstOfMonth },
      });
      setSuccess(
        `Monthly rent cycle ${formatDate(res.billing_month)}: created ${res.created_count}, skipped ${res.skipped_existing_count} existing.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to generate monthly rent");
    }
  }

  async function handleManualPayment(e: FormEvent) {
    e.preventDefault();
    if (!manualLedger) return;
    setError(null);
    try {
      const res = await apiRequest<PaymentConfirmResponse>("/api/payments/manual", {
        method: "POST",
        body: {
          ledger_entry_id: manualLedger.id,
          amount: Number(manualForm.amount),
          payment_method: manualForm.payment_method,
          reference_number: manualForm.reference_number.trim() || null,
          notes: manualForm.notes.trim() || null,
        },
      });
      setManualLedger(null);
      setSuccess(`Offline payment recorded. Receipt ${res.receipt.receipt_number} issued.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Manual payment failed");
    }
  }

  async function handleSaveUpiConfig(e: FormEvent) {
    e.preventDefault();
    if (!upiPropId) return;
    setUpiSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiRequest<PropertyOut>(`/api/properties/${upiPropId}`, {
        method: "PATCH",
        body: {
          upi_id: upiIdInput.trim() || null,
          upi_qr_image: upiQrInput || null,
        },
      });
      setUpiDrawerOpen(false);
      setSuccess(`Updated UPI ID & QR code for ${updated.name}. Students can see it on checkout.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save UPI & QR configuration");
    } finally {
      setUpiSaving(false);
    }
  }

  async function handleReviewUpi(submissionId: string, decision: "approved" | "rejected") {
    setError(null);
    setSuccess(null);
    try {
      const reviewed = await apiRequest<UPISubmissionOut>(
        `/api/payments/upi-submissions/${submissionId}/review`,
        {
          method: "POST",
          body: {
            status: decision,
            review_notes:
              decision === "approved"
                ? "Verified in UPI/bank statement"
                : "Transaction reference not found in statement",
          },
        }
      );
      setSuccess(
        decision === "approved"
          ? `Approved UPI payment of ${formatINR(reviewed.amount)} (UTR ${reviewed.utr_number}) and issued receipt.`
          : `Declined UPI proof (UTR ${reviewed.utr_number}).`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not review UPI payment");
    }
  }

  async function openReceipt(paymentId: string) {
    try {
      const rec = await apiRequest<ReceiptDetailOut>(`/api/payments/${paymentId}/receipt`);
      setActiveReceipt(rec);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load receipt");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A909E]">
            Collections &amp; Ledger
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[#F4F5F7]">
            Rent Ledger &amp; Payment Receipts
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const selected = properties.find((p) => p.id === upiPropId) ?? properties[0];
              if (selected) {
                setUpiPropId(selected.id);
                setUpiIdInput(selected.upi_id ?? "");
                setUpiQrInput(selected.upi_qr_image ?? "");
              }
              setUpiDrawerOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-[#11131A] px-4 py-2.5 text-xs font-semibold text-[#F4F5F7] transition hover:border-[#8B7CFF]/60"
          >
            <QrCode className="h-4 w-4 text-[#8B7CFF]" />
            <span>Set UPI ID &amp; QR Code</span>
          </button>
          <button
            type="button"
            onClick={() => void handleGenerateMonthlyRent()}
            className="inline-flex items-center gap-2 rounded-full bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A]"
          >
            <CalendarPlus className="h-4 w-4" />
            <span>Generate This Month&apos;s Rent</span>
          </button>
        </div>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />
      <ToastBanner message={success} kind="success" onDismiss={() => setSuccess(null)} />

      {upiSubmissions.length > 0 && (
        <section className="rounded-2xl border border-[#8B7CFF]/35 bg-[#11131A] p-5">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-[#8B7CFF]" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#F4F5F7]">
              Pending Student UPI / QR Payments ({upiSubmissions.length})
            </h2>
          </div>
          <div className="mt-3 space-y-2.5">
            {upiSubmissions.map((sub) => (
              <div
                key={sub.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#171A23] p-4"
              >
                <div>
                  <p className="font-bold text-[#F4F5F7]">
                    {sub.student_name} ·{" "}
                    <span className="font-mono text-[#2BE39B]">{formatINR(sub.amount)}</span>
                  </p>
                  <p className="mt-1 text-xs text-[#8A909E]">
                    {sub.property_name} • R{sub.room_number}/{sub.bed_label} •{" "}
                    <span className="capitalize">{sub.charge_type.replace(/_/g, " ")}</span>
                  </p>
                  <p className="mt-1 font-mono text-xs text-[#F7C547]">
                    UTR / Ref: {sub.utr_number}
                  </p>
                  {sub.notes && <p className="mt-0.5 text-xs text-[#8A909E]">{sub.notes}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleReviewUpi(sub.id, "rejected")}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-[#11131A] px-3 py-1.5 text-xs font-semibold text-[#8A909E] hover:border-[#FF6A4D] hover:text-[#FF6A4D]"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Decline</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReviewUpi(sub.id, "approved")}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#2BE39B] px-3.5 py-1.5 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Approve &amp; Issue Receipt</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { val: "", label: "All" },
          { val: "overdue", label: "Overdue" },
          { val: "pending", label: "Pending" },
          { val: "partial", label: "Partial" },
          { val: "paid", label: "Paid" },
        ].map((f) => (
          <button
            key={f.val}
            type="button"
            onClick={() => {
              setStatusFilter(f.val);
              void loadAll(f.val);
            }}
            className={`rounded-full border px-4 py-2 text-xs font-semibold transition ${
              statusFilter === f.val
                ? "border-[#2BE39B] bg-[#2BE39B] text-[#090A0E]"
                : "border-white/[0.08] bg-[#11131A] text-[#8A909E]"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-8 text-center text-sm text-[#8A909E]">
          Loading ledger...
        </div>
      ) : (
        <>
          <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-5">
            <h2 className="text-base font-bold text-[#F4F5F7]">Rent &amp; Deposit Invoices</h2>

            {/* Mobile Card View */}
            <div className="mt-4 space-y-2.5 md:hidden">
              {ledgers.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-white/[0.08] bg-[#171A23] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#F4F5F7]">{item.student_name}</p>
                      <p className="text-xs text-[#8A909E]">
                        {item.property_name} • R{item.room_number}/{item.bed_label}
                      </p>
                    </div>
                    <StatusBadge value={item.status} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="capitalize text-[#B4BAC6]">
                      {item.charge_type.replace(/_/g, " ")} · Due {formatDate(item.due_date)}
                    </span>
                    <span className="font-mono text-sm font-bold text-[#F4F5F7] tabular-nums">
                      {formatINR(item.balance_due)}
                    </span>
                  </div>
                  {item.status !== "paid" && item.status !== "waived" && (
                    <button
                      type="button"
                      onClick={() => {
                        setManualLedger(item);
                        setManualForm({
                          amount: String(item.balance_due),
                          payment_method: "upi_manual",
                          reference_number: "",
                          notes: "",
                        });
                      }}
                      className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#11131A] px-3 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#2BE39B]"
                    >
                      <IndianRupee className="h-3.5 w-3.5 text-[#2BE39B]" />
                      <span>Record Offline</span>
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-[#8A909E]">
                    <th className="pb-2.5 pr-4">Resident</th>
                    <th className="pb-2.5 pr-4">Unit</th>
                    <th className="pb-2.5 pr-4">Type</th>
                    <th className="pb-2.5 pr-4">Due Date</th>
                    <th className="pb-2.5 pr-4">Balance</th>
                    <th className="pb-2.5 pr-4">Status</th>
                    <th className="pb-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {ledgers.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3 pr-4 font-semibold text-[#F4F5F7]">{item.student_name}</td>
                      <td className="py-3 pr-4 text-xs text-[#8A909E]">
                        {item.property_name} • R{item.room_number}/{item.bed_label}
                      </td>
                      <td className="py-3 pr-4 capitalize text-xs text-[#B4BAC6]">
                        {item.charge_type.replace(/_/g, " ")}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-xs text-[#B4BAC6]">
                        {formatDate(item.due_date)}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 font-mono font-bold text-[#F4F5F7] tabular-nums">
                        {formatINR(item.balance_due)}
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge value={item.status} />
                      </td>
                      <td className="py-3 text-right">
                        {item.status !== "paid" && item.status !== "waived" && (
                          <button
                            type="button"
                            onClick={() => {
                              setManualLedger(item);
                              setManualForm({
                                amount: String(item.balance_due),
                                payment_method: "upi_manual",
                                reference_number: "",
                                notes: "",
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#171A23] px-3 py-1.5 text-xs font-semibold text-[#F4F5F7] hover:border-[#2BE39B]"
                          >
                            <IndianRupee className="h-3 w-3 text-[#2BE39B]" />
                            <span>Record Offline</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-5">
            <h2 className="text-base font-bold text-[#F4F5F7]">Recent Verified Payments</h2>

            {/* Mobile Card View */}
            <div className="mt-4 space-y-2.5 md:hidden">
              {payments.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#171A23] p-3.5"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-bold text-[#2BE39B] tabular-nums">
                      {formatINR(p.amount)}
                    </p>
                    <p className="truncate font-mono text-[11px] text-[#8A909E]">
                      {p.receipt_number ?? "—"} · {p.payment_method.replace(/_/g, " ")}
                    </p>
                    <p className="text-[11px] text-[#8A909E]">{formatDate(p.paid_at)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openReceipt(p.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[0.1] bg-[#11131A] px-3 py-2 text-xs font-semibold text-[#F4F5F7]"
                  >
                    <Receipt className="h-3.5 w-3.5 text-[#2BE39B]" />
                    <span>Receipt</span>
                  </button>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-[#8A909E]">
                    <th className="pb-2.5 pr-4">Paid At</th>
                    <th className="pb-2.5 pr-4">Receipt</th>
                    <th className="pb-2.5 pr-4">Method</th>
                    <th className="pb-2.5 pr-4">Amount</th>
                    <th className="pb-2.5 text-right">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap py-3 pr-4 text-xs text-[#B4BAC6]">
                        {formatDate(p.paid_at)}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs font-semibold text-[#F4F5F7]">
                        {p.receipt_number ?? "—"}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 uppercase text-xs text-[#B4BAC6]">
                        {p.payment_method.replace(/_/g, " ")}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 font-mono font-semibold text-[#2BE39B] tabular-nums">
                        {formatINR(p.amount)}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void openReceipt(p.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs font-semibold text-[#F4F5F7] hover:bg-[#171A23]"
                        >
                          <Receipt className="h-3.5 w-3.5 text-[#2BE39B]" />
                          <span>Receipt</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <SlideDrawer
        open={Boolean(manualLedger)}
        title={`Record Offline Payment — ${manualLedger?.student_name ?? ""}`}
        subtitle={`Remaining invoice balance: ${formatINR(manualLedger?.balance_due)}`}
        onClose={() => setManualLedger(null)}
      >
        <form onSubmit={handleManualPayment} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">Amount (₹)</label>
            <input
              type="number"
              required
              min={1}
              max={Number(manualLedger?.balance_due ?? 0)}
              step="0.01"
              value={manualForm.amount}
              onChange={(e) => setManualForm((f) => ({ ...f, amount: e.target.value }))}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 font-mono text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">Method</label>
            <select
              value={manualForm.payment_method}
              onChange={(e) =>
                setManualForm((f) => ({
                  ...f,
                  payment_method: e.target.value as "cash" | "upi_manual" | "bank_transfer",
                }))
              }
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm"
            >
              <option value="upi_manual">UPI (Direct)</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer / NEFT</option>
            </select>
          </div>
          <input
            type="text"
            placeholder="Reference / UTR Number (optional)"
            value={manualForm.reference_number}
            onChange={(e) => setManualForm((f) => ({ ...f, reference_number: e.target.value }))}
            className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm"
          />
          <textarea
            rows={2}
            placeholder="Notes (optional)"
            value={manualForm.notes}
            onChange={(e) => setManualForm((f) => ({ ...f, notes: e.target.value }))}
            className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#090A0E] hover:bg-[#52F27A]"
          >
            Confirm Payment & Issue Receipt
          </button>
        </form>
      </SlideDrawer>

      <ReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />

      <SlideDrawer
        open={upiDrawerOpen}
        title="Configure UPI ID & QR Code"
        subtitle="Students see this UPI ID and QR code immediately when clicking Pay Online / Settle Payment."
        onClose={() => setUpiDrawerOpen(false)}
      >
        <form onSubmit={handleSaveUpiConfig} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">PG Property</label>
            <select
              value={upiPropId}
              onChange={(e) => {
                const nextId = e.target.value;
                setUpiPropId(nextId);
                const found = properties.find((p) => p.id === nextId);
                setUpiIdInput(found?.upi_id ?? "");
                setUpiQrInput(found?.upi_qr_image ?? "");
              }}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.area})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
              Merchant / Owner UPI ID
            </label>
            <input
              type="text"
              placeholder="e.g. pgpilot@okaxis or 9876543210@ybl"
              value={upiIdInput}
              onChange={(e) => setUpiIdInput(e.target.value)}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 font-mono text-sm text-[#F4F5F7] placeholder:text-[#8A909E] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
              Upload QR Code Image (PNG / JPEG / WEBP, max 500 KB)
            </label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 500 * 1024) {
                  setError("QR code image must be under 500 KB.");
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === "string") {
                    setUpiQrInput(reader.result);
                  }
                };
                reader.readAsDataURL(file);
              }}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-3 py-2 text-xs text-[#8A909E]"
            />
            {upiQrInput && (
              <div className="mt-3 flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#171A23] p-3">
                <img
                  src={upiQrInput}
                  alt="PG UPI QR preview"
                  className="h-24 w-24 rounded-lg bg-white p-1 object-contain"
                />
                <button
                  type="button"
                  onClick={() => setUpiQrInput("")}
                  className="rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs font-semibold text-[#FF6A4D] hover:border-[#FF6A4D]"
                >
                  Remove QR
                </button>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={upiSaving || !upiPropId}
            className="w-full rounded-xl bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#090A0E] hover:bg-[#52F27A] disabled:opacity-60"
          >
            {upiSaving ? "Saving..." : "Save UPI ID & QR Code"}
          </button>
        </form>
      </SlideDrawer>
    </div>
  );
}
