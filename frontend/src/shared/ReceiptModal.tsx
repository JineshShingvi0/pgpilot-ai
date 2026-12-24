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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#171A18]/55 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-[#DFD7C8] bg-[#FFFDF9] shadow-2xl">
        <div className="no-print flex items-center justify-between border-b border-[#E4DDD0] bg-[#FBF9F4] px-6 py-4">
          <div className="flex items-center gap-2 text-sm font-bold text-[#171A18]">
            <Receipt className="h-4 w-4 text-[#C85A32]" />
            <span>Verified Payment Receipt</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4DDD0] bg-white px-3 py-1.5 text-xs font-semibold text-[#171A18] hover:bg-[#F6F3EC]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E4DDD0] p-1.5 text-[#525852] hover:bg-[#F6F3EC]"
              aria-label="Close receipt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <div className="flex items-start justify-between border-b border-dashed border-[#D8D1C4] pb-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#C85A32]">
                PGPilot AI
              </p>
              <h3 className="mt-1 text-xl font-bold text-[#171A18]">{receipt.property_name}</h3>
              <p className="mt-0.5 text-xs text-[#6B7069]">
                Room {receipt.room_number} • Bed {receipt.bed_label}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-[#6B7069]">Receipt No.</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-[#171A18]">
                {receipt.receipt_number}
              </p>
            </div>
          </div>

          <div className="my-6 rounded-2xl bg-[#F6F3EC] p-5 text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7069]">
              Amount Paid
            </p>
            <p className="mt-1 font-mono text-3xl font-bold text-[#1E7A56] tabular-nums">
              {formatINR(receipt.amount_paid)}
            </p>
            <p className="mt-1 text-xs capitalize text-[#525852]">
              {receipt.charge_type.replace(/_/g, " ")}
              {receipt.billing_month ? ` • Cycle ${formatDate(receipt.billing_month)}` : ""}
            </p>
          </div>

          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-[#6B7069]">Resident</dt>
              <dd className="font-semibold text-[#171A18]">{receipt.student_name}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#6B7069]">Payment Method</dt>
              <dd className="font-medium uppercase text-[#171A18]">
                {receipt.payment_method.replace(/_/g, " ")}
              </dd>
            </div>
            {receipt.gateway_payment_id && (
              <div className="flex justify-between">
                <dt className="text-[#6B7069]">Transaction Ref</dt>
                <dd className="font-mono text-xs text-[#171A18]">{receipt.gateway_payment_id}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-[#6B7069]">Paid On</dt>
              <dd className="text-[#171A18]">{formatDate(receipt.paid_at)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#6B7069]">Issued At</dt>
              <dd className="text-[#171A18]">{formatDate(receipt.issued_at)}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
