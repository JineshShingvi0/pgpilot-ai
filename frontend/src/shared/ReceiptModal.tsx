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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141513]/55 p-4 backdrop-blur-[3px]">
      <div className="w-full max-w-lg overflow-hidden rounded-[24px] border border-[#E3E1D8] bg-[#FAF9F6] shadow-2xl">
        <div className="no-print flex items-center justify-between border-b border-[#E3E1D8] bg-[#F2F1EC] px-6 py-4">
          <div className="flex items-center gap-2 text-sm font-bold text-[#141513]">
            <Receipt className="h-4 w-4 text-[#DF7A47]" />
            <span>Verified Payment Signal Receipt</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E3E1D8] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#141513] hover:bg-[#F2F1EC]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[#E3E1D8] bg-white p-1.5 text-[#686A63] hover:text-[#141513]"
              aria-label="Close receipt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <div className="flex items-start justify-between border-b border-dashed border-[#D3D0C4] pb-5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#686A63]">
                PGPilot Vitals
              </p>
              <h3 className="mt-1 text-xl font-bold text-[#141513]">{receipt.property_name}</h3>
              <p className="mt-0.5 text-xs text-[#686A63]">
                Room {receipt.room_number} • Bed {receipt.bed_label}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-[#686A63]">Receipt No.</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-[#141513]">
                {receipt.receipt_number}
              </p>
            </div>
          </div>

          <div className="signal-grad-slate my-6 rounded-[20px] p-5 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/80">
              Amount Settled
            </p>
            <p className="font-dot mt-1 text-4xl text-white">{formatINR(receipt.amount_paid)}</p>
            <p className="mt-1.5 text-xs capitalize text-white/85">
              {receipt.charge_type.replace(/_/g, " ")}
              {receipt.billing_month ? ` • Cycle ${formatDate(receipt.billing_month)}` : ""}
            </p>
          </div>

          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-[#686A63]">Resident</dt>
              <dd className="font-semibold text-[#141513]">{receipt.student_name}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#686A63]">Payment Method</dt>
              <dd className="font-medium uppercase text-[#141513]">
                {receipt.payment_method.replace(/_/g, " ")}
              </dd>
            </div>
            {receipt.gateway_payment_id && (
              <div className="flex justify-between">
                <dt className="text-[#686A63]">Transaction Ref</dt>
                <dd className="font-mono text-xs text-[#141513]">{receipt.gateway_payment_id}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-[#686A63]">Paid On</dt>
              <dd className="text-[#141513]">{formatDate(receipt.paid_at)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#686A63]">Issued At</dt>
              <dd className="text-[#141513]">{formatDate(receipt.issued_at)}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
