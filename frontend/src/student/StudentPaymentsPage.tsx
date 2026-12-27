import { useEffect, useState, type FormEvent } from "react";
import { Check, CheckCircle2, Copy, CreditCard, Lock, QrCode, Receipt } from "lucide-react";

import { ReceiptModal } from "../shared/ReceiptModal";
import { ApiError, apiRequest } from "../shared/api";
import type {
  CreatePaymentOrderResponse,
  LedgerUPIInfoResponse,
  PaginatedResponse,
  PaymentConfigResponse,
  PaymentConfirmResponse,
  PaymentOut,
  ReceiptDetailOut,
  RentLedgerOut,
  UPISubmissionOut,
} from "../shared/types";
import { SlideDrawer, StatusBadge, ToastBanner, formatDate, formatINR } from "../shared/ui";

interface RazorpayHandlerResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

export function StudentPaymentsPage() {
  const [ledgers, setLedgers] = useState<RentLedgerOut[]>([]);
  const [payments, setPayments] = useState<PaymentOut[]>([]);
  const [upiSubmissions, setUpiSubmissions] = useState<UPISubmissionOut[]>([]);
  const [payConfig, setPayConfig] = useState<PaymentConfigResponse | null>(null);
  const [payAmounts, setPayAmounts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Unified Settle Payment Drawer State
  const [settleTarget, setSettleTarget] = useState<{
    item: RentLedgerOut;
    amount: number;
    upiInfo: LedgerUPIInfoResponse | null;
  } | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [utrNumber, setUtrNumber] = useState("");
  const [utrNotes, setUtrNotes] = useState("");
  const [utrBusy, setUtrBusy] = useState(false);
  const [sandboxMethod, setSandboxMethod] = useState<"upi" | "card" | "netbanking">("upi");
  const [gatewayBusy, setGatewayBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptDetailOut | null>(null);

  async function loadBilling() {
    setLoading(true);
    try {
      const [ledRes, payRes, cfgRes, upiRes] = await Promise.all([
        apiRequest<PaginatedResponse<RentLedgerOut>>("/api/rent-ledger?limit=50"),
        apiRequest<PaginatedResponse<PaymentOut>>("/api/payments?limit=50"),
        apiRequest<PaymentConfigResponse>("/api/payments/config"),
        apiRequest<PaginatedResponse<UPISubmissionOut>>("/api/payments/upi-submissions?limit=30"),
      ]);
      setLedgers(ledRes.items);
      setPayments(payRes.items);
      setPayConfig(cfgRes);
      setUpiSubmissions(upiRes.items);
      const defaults: Record<string, string> = {};
      for (const item of ledRes.items) {
        defaults[item.id] = String(item.balance_due);
      }
      setPayAmounts(defaults);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load rent & payments");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadBilling();
  }, []);

  async function openReceipt(paymentId: string) {
    try {
      const rec = await apiRequest<ReceiptDetailOut>(`/api/payments/${paymentId}/receipt`);
      setActiveReceipt(rec);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load receipt");
    }
  }

  async function handleOpenSettle(item: RentLedgerOut) {
    const rawAmount = Number(payAmounts[item.id] ?? item.balance_due);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > Number(item.balance_due)) {
      setError(`Enter a valid amount between ₹1 and ${formatINR(item.balance_due)}`);
      return;
    }

    setBusyId(item.id);
    setError(null);
    setSuccess(null);
    setCopiedUpi(false);
    setUtrNumber("");
    setUtrNotes("");

    try {
      const upiInfo = await apiRequest<LedgerUPIInfoResponse>(
        `/api/payments/ledger/${item.id}/upi-info`
      );
      setSettleTarget({ item, amount: rawAmount, upiInfo });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load payment details");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSubmitUpiProof(e: FormEvent) {
    e.preventDefault();
    if (!settleTarget) return;
    setUtrBusy(true);
    setError(null);
    try {
      await apiRequest<UPISubmissionOut>("/api/payments/upi-submissions", {
        method: "POST",
        body: {
          ledger_entry_id: settleTarget.item.id,
          amount: settleTarget.amount,
          utr_number: utrNumber.trim(),
          notes: utrNotes.trim() || null,
        },
      });
      setSettleTarget(null);
      setSuccess(
        "UPI payment reference submitted! Your PG owner will verify and issue your receipt."
      );
      await loadBilling();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit UPI reference");
    } finally {
      setUtrBusy(false);
    }
  }

  async function handleGatewayCheckout() {
    if (!settleTarget) return;
    const { item, amount } = settleTarget;
    const gateway = payConfig?.razorpay_configured ? "razorpay" : "sandbox";
    if (!payConfig?.razorpay_configured && !payConfig?.sandbox_enabled) {
      setError("Online card/UPI gateway is not configured yet. Please use the Owner UPI/QR option.");
      return;
    }

    setGatewayBusy(true);
    setError(null);
    try {
      const idempotencyKey = `web_${item.id.slice(0, 8)}_${Date.now()}`;
      const order = await apiRequest<CreatePaymentOrderResponse>("/api/payments/orders", {
        method: "POST",
        body: {
          ledger_entry_id: item.id,
          amount,
          gateway,
          idempotency_key: idempotencyKey,
        },
      });

      if (order.gateway === "sandbox") {
        const verified = await apiRequest<PaymentConfirmResponse>("/api/payments/sandbox/complete", {
          method: "POST",
          body: {
            payment_order_id: order.payment_order_id,
            method_label: sandboxMethod,
          },
        });
        setSettleTarget(null);
        setSuccess(`Test payment completed! Receipt ${verified.receipt.receipt_number} issued.`);
        await loadBilling();
        return;
      }

      if (!window.Razorpay) {
        setError(
          "Razorpay Checkout script is unavailable right now. Please check network connectivity and retry."
        );
        setGatewayBusy(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: order.key_id,
        amount: order.amount_paise,
        currency: order.currency,
        name: "PGPilot AI",
        description: `${item.property_name ?? "PG"} — ${item.charge_type.replace(/_/g, " ")}`,
        order_id: order.gateway_order_id,
        prefill: order.prefill,
        theme: { color: "#2BE39B" },
        handler: async (response: RazorpayHandlerResponse) => {
          try {
            const verified = await apiRequest<PaymentConfirmResponse>("/api/payments/verify", {
              method: "POST",
              body: {
                payment_order_id: order.payment_order_id,
                gateway: "razorpay",
                gateway_order_id: response.razorpay_order_id,
                gateway_payment_id: response.razorpay_payment_id,
                gateway_signature: response.razorpay_signature,
              },
            });
            setSettleTarget(null);
            setSuccess(`Payment verified! Receipt ${verified.receipt.receipt_number} issued.`);
            await loadBilling();
          } catch (verifyErr) {
            setError(
              verifyErr instanceof ApiError
                ? verifyErr.message
                : "Payment signature verification failed"
            );
          } finally {
            setGatewayBusy(false);
          }
        },
        modal: {
          ondismiss: () => setGatewayBusy(false),
        },
      });
      rzp.open();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not initialize online checkout");
      setGatewayBusy(false);
    }
  }

  function handleCopyUpi(upi: string) {
    void navigator.clipboard?.writeText(upi);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  }

  const hasOwnerUpi = Boolean(
    settleTarget?.upiInfo?.upi_id || settleTarget?.upiInfo?.upi_qr_image
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A909E]">
            Billing &amp; Receipts
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[#F4F5F7]">Rent Ledger &amp; Payments</h1>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#2BE39B]/30 bg-[#2BE39B]/10 px-3.5 py-1 text-xs font-semibold text-[#2BE39B]">
          <Lock className="h-3.5 w-3.5" />
          <span>
            {payConfig?.razorpay_configured
              ? "Razorpay + Direct UPI Checkout"
              : payConfig?.sandbox_enabled
                ? "Direct UPI/QR & Test Checkout"
                : "Direct Owner UPI / QR"}
          </span>
        </div>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />
      <ToastBanner message={success} kind="success" onDismiss={() => setSuccess(null)} />

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-8 text-center text-sm text-[#8A909E]">
          Loading your rent ledger...
        </div>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#B4BAC6]">
              Invoices &amp; Dues
            </h2>
            {ledgers.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6 text-sm text-[#8A909E]">
                No rent or deposit invoices found yet.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {ledgers.map((item) => {
                  const payable = item.status !== "paid" && item.status !== "waived";
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#11131A] p-5"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-base font-bold capitalize text-[#F4F5F7]">
                              {item.charge_type.replace(/_/g, " ")}
                            </p>
                            <p className="text-xs text-[#8A909E]">
                              {item.property_name} • Room {item.room_number} Bed {item.bed_label}
                            </p>
                          </div>
                          <StatusBadge value={item.status} />
                        </div>

                        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#171A23] p-3 text-xs">
                          <div>
                            <span className="text-[#8A909E]">Total</span>
                            <p className="mt-0.5 font-mono font-semibold tabular-nums">
                              {formatINR(item.amount_due)}
                            </p>
                          </div>
                          <div>
                            <span className="text-[#8A909E]">Paid</span>
                            <p className="mt-0.5 font-mono font-semibold text-[#2BE39B] tabular-nums">
                              {formatINR(item.amount_paid)}
                            </p>
                          </div>
                          <div>
                            <span className="text-[#8A909E]">Balance</span>
                            <p className="mt-0.5 font-mono font-bold text-[#F4F5F7] tabular-nums">
                              {formatINR(item.balance_due)}
                            </p>
                          </div>
                        </div>

                        <p className="mt-2.5 text-xs text-[#8A909E]">
                          Due Date:{" "}
                          <span className="font-medium text-[#F4F5F7]">
                            {formatDate(item.due_date)}
                          </span>
                          {item.billing_month ? ` • Cycle ${formatDate(item.billing_month)}` : ""}
                        </p>
                      </div>

                      {payable ? (
                        <div className="mt-4 flex flex-col gap-2 border-t border-white/[0.08] pt-4 sm:flex-row sm:items-center">
                          <input
                            type="number"
                            min={1}
                            max={Number(item.balance_due)}
                            step="0.01"
                            value={payAmounts[item.id] ?? String(item.balance_due)}
                            onChange={(e) =>
                              setPayAmounts((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            aria-label="Payment amount in INR"
                            className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-3 py-2 font-mono text-sm text-[#F4F5F7] placeholder:text-[#8A909E] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 sm:w-32"
                          />
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleOpenSettle(item)}
                            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-full bg-[#2BE39B] px-4 py-2.5 text-xs font-bold text-[#090A0E] transition hover:bg-[#52F27A] disabled:opacity-60"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>
                              {busyId === item.id ? "Loading Options..." : "Pay / Settle"}
                            </span>
                          </button>
                        </div>
                      ) : (
                        <div className="mt-4 flex items-center gap-1.5 border-t border-white/[0.08] pt-3 text-xs font-semibold text-[#2BE39B]">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Settled</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {upiSubmissions.length > 0 && (
            <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6">
              <h2 className="text-base font-bold text-[#F4F5F7]">Submitted UPI / QR References</h2>
              <div className="mt-3 space-y-2.5">
                {upiSubmissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#171A23] px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#F4F5F7]">
                        {sub.property_name} ·{" "}
                        <span className="capitalize">{sub.charge_type.replace(/_/g, " ")}</span> ·{" "}
                        <span className="font-mono text-[#2BE39B]">{formatINR(sub.amount)}</span>
                      </p>
                      <p className="mt-0.5 font-mono text-[#8A909E]">UTR: {sub.utr_number}</p>
                    </div>
                    <StatusBadge value={sub.status} />
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 sm:p-6">
            <h2 className="text-base font-bold text-[#F4F5F7]">Payment History &amp; Digital Receipts</h2>
            {payments.length === 0 ? (
              <p className="mt-3 text-sm text-[#8A909E]">No completed payments recorded yet.</p>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="mt-4 space-y-2.5 md:hidden">
                  {payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#171A23] p-3.5"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-bold text-[#F4F5F7] tabular-nums">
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
                        <th className="pb-2.5 pr-4">Date</th>
                        <th className="pb-2.5 pr-4">Receipt</th>
                        <th className="pb-2.5 pr-4">Method</th>
                        <th className="pb-2.5 pr-4">Amount</th>
                        <th className="pb-2.5 pr-4">Status</th>
                        <th className="pb-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td className="whitespace-nowrap py-3 pr-4 text-[#B4BAC6]">
                            {formatDate(p.paid_at)}
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs font-semibold text-[#F4F5F7]">
                            {p.receipt_number ?? "—"}
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4 uppercase text-xs text-[#B4BAC6]">
                            {p.payment_method.replace(/_/g, " ")}
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4 font-mono font-semibold text-[#F4F5F7] tabular-nums">
                            {formatINR(p.amount)}
                          </td>
                          <td className="py-3 pr-4">
                            <StatusBadge value={p.status} />
                          </td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              onClick={() => void openReceipt(p.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#171A23] px-3 py-1.5 text-xs font-semibold text-[#F4F5F7] hover:bg-[#1E222E]"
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
              </>
            )}
          </section>
        </>
      )}

      <ReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />

      {/* Unified Settle Payment Drawer: Owner UPI/QR + Online Checkout */}
      <SlideDrawer
        open={settleTarget !== null}
        title="Settle Payment"
        subtitle={
          settleTarget
            ? `${settleTarget.item.property_name ?? "PG"} · ${settleTarget.item.charge_type.replace(/_/g, " ")}`
            : undefined
        }
        onClose={() => setSettleTarget(null)}
      >
        {settleTarget && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-white/[0.08] bg-[#171A23] p-4">
              <p className="text-xs text-[#8A909E]">Amount to Pay</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#2BE39B]">
                {formatINR(settleTarget.amount)}
              </p>
            </div>

            {hasOwnerUpi && (
              <div className="space-y-4 rounded-2xl border border-[#8B7CFF]/35 bg-[#171A23] p-4">
                <div className="flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-[#8B7CFF]" />
                  <h3 className="text-sm font-bold text-[#F4F5F7]">
                    Scan QR or Pay Direct to Owner UPI
                  </h3>
                </div>

                {settleTarget.upiInfo?.upi_qr_image && (
                  <div className="flex justify-center rounded-xl bg-white p-3">
                    <img
                      src={settleTarget.upiInfo.upi_qr_image}
                      alt="Owner UPI QR Code"
                      className="h-48 w-48 object-contain"
                    />
                  </div>
                )}

                {settleTarget.upiInfo?.upi_id && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.1] bg-[#11131A] px-3.5 py-2.5">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8A909E]">
                        Owner UPI ID
                      </p>
                      <p className="font-mono text-sm font-bold text-[#F4F5F7]">
                        {settleTarget.upiInfo.upi_id}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyUpi(settleTarget.upiInfo?.upi_id ?? "")}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#171A23] px-2.5 py-1.5 text-xs font-semibold text-[#F4F5F7] hover:border-[#2BE39B]"
                      >
                        {copiedUpi ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#2BE39B]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-[#8A909E]" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      <a
                        href={`upi://pay?pa=${encodeURIComponent(
                          settleTarget.upiInfo.upi_id
                        )}&pn=${encodeURIComponent(
                          settleTarget.upiInfo.property_name
                        )}&am=${settleTarget.amount}&cu=INR`}
                        className="rounded-lg bg-[#8B7CFF] px-3 py-1.5 text-xs font-bold text-[#090A0E] hover:opacity-90"
                      >
                        Open UPI App
                      </a>
                    </div>
                  </div>
                )}

                <form onSubmit={handleSubmitUpiProof} className="space-y-3 border-t border-white/[0.08] pt-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                      UTR / UPI Transaction ID (after paying)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={6}
                      maxLength={64}
                      placeholder="e.g. 436120984512"
                      value={utrNumber}
                      onChange={(e) => setUtrNumber(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.1] bg-[#11131A] px-3.5 py-2 font-mono text-sm text-[#F4F5F7] placeholder:text-[#8A909E] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Optional note (e.g. Paid via GPay)"
                    value={utrNotes}
                    onChange={(e) => setUtrNotes(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.1] bg-[#11131A] px-3.5 py-2 text-xs text-[#F4F5F7] placeholder:text-[#8A909E] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                  />
                  <button
                    type="submit"
                    disabled={utrBusy}
                    className="w-full rounded-xl bg-[#2BE39B] px-4 py-2.5 text-xs font-bold text-[#090A0E] transition hover:bg-[#52F27A] disabled:opacity-60"
                  >
                    {utrBusy ? "Submitting Reference..." : "Submit UPI Payment Proof"}
                  </button>
                </form>
              </div>
            )}

            {!hasOwnerUpi &&
              !payConfig?.razorpay_configured &&
              !payConfig?.sandbox_enabled && (
                <div className="rounded-2xl border border-white/[0.08] bg-[#171A23] p-4 text-xs text-[#B4BAC6]">
                  Your PG owner has not uploaded a UPI QR code or UPI ID yet. Pay directly in
                  person or ask your owner to add their UPI details in Properties &amp; Beds.
                </div>
              )}

            {/* Instant Gateway Checkout */}
            {(payConfig?.razorpay_configured || payConfig?.sandbox_enabled) && (
              <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#171A23] p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#B4BAC6]">
                  {payConfig?.razorpay_configured
                    ? "Pay Instantly via Razorpay"
                    : "Dev Test Checkout Simulator"}
                </p>

                {!payConfig?.razorpay_configured && (
                  <div className="grid grid-cols-3 gap-2">
                    {(["upi", "card", "netbanking"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSandboxMethod(m)}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold uppercase transition ${
                          sandboxMethod === m
                            ? "border-[#2BE39B] bg-[#2BE39B]/15 text-[#2BE39B]"
                            : "border-white/[0.08] bg-[#11131A] text-[#8A909E]"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  disabled={gatewayBusy}
                  onClick={() => void handleGatewayCheckout()}
                  className="w-full rounded-full border border-[#2BE39B]/50 bg-[#2BE39B]/15 px-5 py-2.5 text-xs font-bold text-[#2BE39B] transition hover:bg-[#2BE39B] hover:text-[#090A0E] disabled:opacity-60"
                >
                  {gatewayBusy
                    ? "Processing..."
                    : payConfig?.razorpay_configured
                      ? `Pay ${formatINR(settleTarget.amount)} with Razorpay`
                      : `Simulate Payment (${formatINR(settleTarget.amount)})`}
                </button>
              </div>
            )}
          </div>
        )}
      </SlideDrawer>
    </div>
  );
}
