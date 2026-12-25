import { Printer, Receipt, X } from "lucide-react";

import type { ReceiptDetailOut } from "./types";
import { formatDate, formatINR } from "./ui";

export function ReceiptModal({
  receipt,
  onClose,
}: {
  receipt: ReceiptDetailOut | null;
  onClose: () => void;
}) {
  if (!receipt) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg overflow-hidden rounded-[22px] border border-white/[0.1] bg-[#11131A] text-[#F4F5F7] shadow-2xl">
        <div className="no-print flex items-center justify-between border-b border-white/[0.08] bg-[#171A23] px-6 py-4">
          <div className="flex items-center gap-2 text-sm font-bold text-[#F4F5F7]">
            <Receipt className="h-4 w-4 text-[#2BE39B]" />
            <span>Verified Payment Receipt</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/[0.12]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/[0.1] p-1.5 text-[#8A909E] hover:text-white"
              aria-label="Close receipt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <div className="flex items-start justify-between border-b border-dashed border-white/[0.12] pb-5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2BE39B]">
                PGPilot AI
              </p>
              <h3 className="mt-1 text-xl font-bold text-[#F4F5F7]">{receipt.property_name}</h3>
              <p className="mt-0.5 text-xs text-[#8A909E]">
                Room {receipt.room_number} • Bed {receipt.bed_label}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-[#8A909E]">Receipt No.</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-[#F4F5F7]">
                {receipt.receipt_number}
              </p>
            </div>
          </div>

          <div className="my-6 rounded-2xl border border-[#2BE39B]/25 bg-[#2BE39B]/10 p-5 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2BE39B]">
              Amount Settled
            </p>
            <p className="mt-1 font-display text-3xl font-bold text-[#F4F5F7] tabular-nums">
              {formatINR(receipt.amount_paid)}
            </p>
            <p className="mt-1 text-xs capitalize text-[#B9C0CC]">
              {receipt.charge_type.replace(/_/g, " ")}
              {receipt.billing_month ? ` • Cycle ${formatDate(receipt.billing_month)}` : ""}
            </p>
          </div>

          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-[#8A909E]">Resident</dt>
              <dd className="font-semibold text-[#F4F5F7]">{receipt.student_name}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#8A909E]">Payment Method</dt>
              <dd className="font-medium uppercase text-[#F4F5F7]">
                {receipt.payment_method.replace(/_/g, " ")}
              </dd>
            </div>
            {receipt.gateway_payment_id && (
              <div className="flex justify-between">
                <dt className="text-[#8A909E]">Transaction Ref</dt>
                <dd className="font-mono text-xs text-[#F4F5F7]">{receipt.gateway_payment_id}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-[#8A909E]">Paid On</dt>
              <dd className="text-[#F4F5F7]">{formatDate(receipt.paid_at)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#8A909E]">Issued At</dt>
              <dd className="text-[#F4F5F7]">{formatDate(receipt.issued_at)}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
