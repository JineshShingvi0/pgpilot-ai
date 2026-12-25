import { useEffect, useState, type FormEvent } from "react";
import { CalendarPlus, IndianRupee, Receipt } from "lucide-react";

import { ReceiptModal } from "../shared/ReceiptModal";
import { ApiError, apiRequest, buildQuery } from "../shared/api";
import type {
  PaginatedResponse,
  PaymentConfirmResponse,
  PaymentOut,
  ReceiptDetailOut,
  RentLedgerOut,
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
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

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
      const [ledRes, payRes] = await Promise.all([
        apiRequest<PaginatedResponse<RentLedgerOut>>(
          `/api/rent-ledger${buildQuery({ status: status || undefined, limit: 50 })}`
        ),
        apiRequest<PaginatedResponse<PaymentOut>>("/api/payments?limit=30"),
      ]);
      setLedgers(ledRes.items);
      setPayments(payRes.items);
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
        <button
          type="button"
          onClick={() => void handleGenerateMonthlyRent()}
          className="inline-flex items-center gap-2 rounded-full bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A]"
        >
          <CalendarPlus className="h-4 w-4" />
          <span>Generate This Month&apos;s Rent</span>
        </button>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />
      <ToastBanner message={success} kind="success" onDismiss={() => setSuccess(null)} />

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
          <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5">
            <h2 className="text-base font-bold text-[#F4F5F7]">Rent & Deposit Invoices</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-[#8A909E]">
                    <th className="pb-2.5">Resident</th>
                    <th className="pb-2.5">Unit</th>
                    <th className="pb-2.5">Type</th>
                    <th className="pb-2.5">Due Date</th>
                    <th className="pb-2.5">Balance</th>
                    <th className="pb-2.5">Status</th>
                    <th className="pb-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {ledgers.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3 font-semibold text-[#F4F5F7]">{item.student_name}</td>
                      <td className="py-3 text-xs text-[#8A909E]">
                        {item.property_name} • R{item.room_number}/{item.bed_label}
                      </td>
                      <td className="py-3 capitalize text-xs text-[#B4BAC6]">
                        {item.charge_type.replace(/_/g, " ")}
                      </td>
                      <td className="py-3 text-xs text-[#B4BAC6]">{formatDate(item.due_date)}</td>
                      <td className="py-3 font-mono font-bold text-[#F4F5F7] tabular-nums">
                        {formatINR(item.balance_due)}
                      </td>
                      <td className="py-3">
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

          <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5">
            <h2 className="text-base font-bold text-[#F4F5F7]">Recent Verified Payments</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-[#8A909E]">
                    <th className="pb-2.5">Paid At</th>
                    <th className="pb-2.5">Receipt</th>
                    <th className="pb-2.5">Method</th>
                    <th className="pb-2.5">Amount</th>
                    <th className="pb-2.5 text-right">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 text-xs text-[#B4BAC6]">{formatDate(p.paid_at)}</td>
                      <td className="py-3 font-mono text-xs font-semibold text-[#F4F5F7]">
                        {p.receipt_number ?? "—"}
                      </td>
                      <td className="py-3 uppercase text-xs text-[#B4BAC6]">
                        {p.payment_method.replace(/_/g, " ")}
                      </td>
                      <td className="py-3 font-mono font-semibold text-[#2BE39B] tabular-nums">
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
    </div>
  );
}
