import { useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Lock, Receipt } from "lucide-react";

import { ReceiptModal } from "../shared/ReceiptModal";
import { ApiError, apiRequest } from "../shared/api";
import type {
  CreatePaymentOrderResponse,
  PaginatedResponse,
  PaymentConfigResponse,
  PaymentConfirmResponse,
  PaymentOut,
  ReceiptDetailOut,
  RentLedgerOut,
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
  const [payConfig, setPayConfig] = useState<PaymentConfigResponse | null>(null);
  const [payAmounts, setPayAmounts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sandboxOrder, setSandboxOrder] = useState<{
    order: CreatePaymentOrderResponse;
    item: RentLedgerOut;
  } | null>(null);
  const [sandboxMethod, setSandboxMethod] = useState<"upi" | "card" | "netbanking">("upi");
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptDetailOut | null>(null);

  async function loadBilling() {
    setLoading(true);
    try {
      const [ledRes, payRes, cfgRes] = await Promise.all([
        apiRequest<PaginatedResponse<RentLedgerOut>>("/api/rent-ledger?limit=50"),
        apiRequest<PaginatedResponse<PaymentOut>>("/api/payments?limit=50"),
        apiRequest<PaymentConfigResponse>("/api/payments/config"),
      ]);
      setLedgers(ledRes.items);
      setPayments(payRes.items);
      setPayConfig(cfgRes);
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

  async function handlePayOnline(item: RentLedgerOut) {
    const rawAmount = Number(payAmounts[item.id] ?? item.balance_due);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > Number(item.balance_due)) {
      setError(`Enter a valid amount between ₹1 and ${formatINR(item.balance_due)}`);
      return;
    }

    setBusyId(item.id);
    setError(null);
    setSuccess(null);

    try {
      const gateway = payConfig?.razorpay_configured ? "razorpay" : "sandbox";
      if (!payConfig?.razorpay_configured && !payConfig?.sandbox_enabled) {
        setError("Online payment gateway is not configured right now.");
        setBusyId(null);
        return;
      }

      const idempotencyKey = `web_${item.id.slice(0, 8)}_${Date.now()}`;
      const order = await apiRequest<CreatePaymentOrderResponse>("/api/payments/orders", {
        method: "POST",
        body: {
          ledger_entry_id: item.id,
          amount: rawAmount,
          gateway,
          idempotency_key: idempotencyKey,
        },
      });

      if (order.gateway === "sandbox") {
        setSandboxOrder({ order, item });
        setBusyId(null);
        return;
      }

      if (!window.Razorpay) {
        setError(
          "Razorpay Checkout script is unavailable right now. Please check network connectivity and retry."
        );
        setBusyId(null);
        return;
      }

      // Initialize Razorpay Checkout without exposing or rendering any keys in UI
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
            setSuccess(
              `Payment verified! Receipt ${verified.receipt.receipt_number} issued.`
            );
            await loadBilling();
          } catch (verifyErr) {
            setError(
              verifyErr instanceof ApiError
                ? verifyErr.message
                : "Payment signature verification failed"
            );
          } finally {
            setBusyId(null);
          }
        },
        modal: {
          ondismiss: () => setBusyId(null),
        },
      });
      rzp.open();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not initialize payment order");
      setBusyId(null);
    }
  }

  async function handleConfirmSandboxPayment() {
    if (!sandboxOrder) return;
    setSandboxBusy(true);
    setError(null);
    try {
      const verified = await apiRequest<PaymentConfirmResponse>("/api/payments/sandbox/complete", {
        method: "POST",
        body: {
          payment_order_id: sandboxOrder.order.payment_order_id,
          method_label: sandboxMethod,
        },
      });
      setSandboxOrder(null);
      setSuccess(
        `Test payment completed! Receipt ${verified.receipt.receipt_number} issued.`
      );
      await loadBilling();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Test payment failed");
    } finally {
      setSandboxBusy(false);
    }
  }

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
              ? "Razorpay Test/Live Checkout"
              : payConfig?.sandbox_enabled
                ? "Dev Test Checkout Active"
                : "Secure Online Checkout"}
          </span>
        </div>
      </div>

      {payConfig && !payConfig.razorpay_configured && payConfig.sandbox_enabled && (
        <div className="rounded-xl border border-[#8B7CFF]/30 bg-[#8B7CFF]/10 px-4 py-3 text-xs text-[#C8C0FF]">
          Razorpay test credentials are not configured in <code className="font-mono">.env</code>{" "}
          yet, so local Test Checkout is active for trying rent and deposit payments end-to-end.
        </div>
      )}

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
              Invoices & Dues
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
                          Due Date: <span className="font-medium text-[#F4F5F7]">{formatDate(item.due_date)}</span>
                          {item.billing_month ? ` • Cycle ${formatDate(item.billing_month)}` : ""}
                        </p>
                      </div>

                      {payable ? (
                        <div className="mt-4 flex items-center gap-2 border-t border-white/[0.08] pt-4">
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
                            className="w-32 rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-3 py-2 font-mono text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                          />
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handlePayOnline(item)}
                            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#2BE39B] px-4 py-2.5 text-xs font-bold text-[#090A0E] transition hover:bg-[#52F27A] disabled:opacity-60"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>{busyId === item.id ? "Opening Checkout..." : "Pay Online"}</span>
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

          <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6">
            <h2 className="text-base font-bold text-[#F4F5F7]">Payment History & Digital Receipts</h2>
            {payments.length === 0 ? (
              <p className="mt-3 text-sm text-[#8A909E]">No completed payments recorded yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-[#8A909E]">
                      <th className="pb-2.5">Date</th>
                      <th className="pb-2.5">Receipt</th>
                      <th className="pb-2.5">Method</th>
                      <th className="pb-2.5">Amount</th>
                      <th className="pb-2.5">Status</th>
                      <th className="pb-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 text-[#B4BAC6]">{formatDate(p.paid_at)}</td>
                        <td className="py-3 font-mono text-xs font-semibold text-[#F4F5F7]">
                          {p.receipt_number ?? "—"}
                        </td>
                        <td className="py-3 uppercase text-xs text-[#B4BAC6]">
                          {p.payment_method.replace(/_/g, " ")}
                        </td>
                        <td className="py-3 font-mono font-semibold text-[#F4F5F7] tabular-nums">
                          {formatINR(p.amount)}
                        </td>
                        <td className="py-3">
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
            )}
          </section>
        </>
      )}

      <ReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />

      <SlideDrawer
        open={sandboxOrder !== null}
        title="Test Payment Checkout"
        subtitle={
          sandboxOrder
            ? `${sandboxOrder.item.property_name ?? "PG"} · ${sandboxOrder.item.charge_type.replace(/_/g, " ")}`
            : undefined
        }
        onClose={() => setSandboxOrder(null)}
      >
        {sandboxOrder && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-white/[0.08] bg-[#171A23] p-4">
              <p className="text-xs text-[#8A909E]">Payable Amount</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#2BE39B]">
                {formatINR(sandboxOrder.order.amount)}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[#8A909E]">
                Order Ref: {sandboxOrder.order.gateway_order_id}
              </p>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#8A909E]">
                Select Simulated Payment Method
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(["upi", "card", "netbanking"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSandboxMethod(m)}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-bold uppercase transition ${
                      sandboxMethod === m
                        ? "border-[#2BE39B] bg-[#2BE39B]/15 text-[#2BE39B]"
                        : "border-white/[0.08] bg-[#171A23] text-[#8A909E]"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={sandboxBusy}
              onClick={() => void handleConfirmSandboxPayment()}
              className="w-full rounded-full bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#090A0E] transition hover:bg-[#52F27A] disabled:opacity-60"
            >
              {sandboxBusy
                ? "Verifying & Issuing Receipt..."
                : `Confirm Test Payment (${formatINR(sandboxOrder.order.amount)})`}
            </button>
          </div>
        )}
      </SlideDrawer>
    </div>
  );
}
