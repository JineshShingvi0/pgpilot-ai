import type { ReactNode } from "react";
import { X } from "lucide-react";

const BADGE_STYLES: Record<string, string> = {
  // Occupancy & Tenancies
  vacant: "bg-[#E7F4ED] text-[#156243] border-[#BBE0CD]",
  occupied: "bg-[#171A18] text-[#F6F3EC] border-[#171A18]",
  reserved: "bg-[#FEF4E4] text-[#9A5B13] border-[#F4D9A6]",
  maintenance: "bg-[#FBEAE5] text-[#A4381A] border-[#F0C0B2]",
  active: "bg-[#E7F4ED] text-[#156243] border-[#BBE0CD]",
  notice_period: "bg-[#FEF4E4] text-[#9A5B13] border-[#F4D9A6]",
  moved_out: "bg-[#EDEAE2] text-[#5B605B] border-[#D8D1C4]",
  // Billing
  paid: "bg-[#E7F4ED] text-[#156243] border-[#BBE0CD]",
  captured: "bg-[#E7F4ED] text-[#156243] border-[#BBE0CD]",
  pending: "bg-[#FEF4E4] text-[#9A5B13] border-[#F4D9A6]",
  partial: "bg-[#E9F1FA] text-[#1C4E80] border-[#BDD6F0]",
  overdue: "bg-[#FBEAE5] text-[#A4381A] border-[#F0C0B2]",
  waived: "bg-[#EDEAE2] text-[#5B605B] border-[#D8D1C4]",
  // Complaints
  open: "bg-[#FBEAE5] text-[#A4381A] border-[#F0C0B2]",
  in_progress: "bg-[#FEF4E4] text-[#9A5B13] border-[#F4D9A6]",
  resolved: "bg-[#E7F4ED] text-[#156243] border-[#BBE0CD]",
  // Urgency & Alerts
  critical: "bg-[#8F1D14] text-[#FFFDF9] border-[#8F1D14]",
  high: "bg-[#FBEAE5] text-[#A4381A] border-[#F0C0B2]",
  medium: "bg-[#FEF4E4] text-[#9A5B13] border-[#F4D9A6]",
  low: "bg-[#EDEAE2] text-[#525852] border-[#D8D1C4]",
  acknowledged: "bg-[#E9F1FA] text-[#1C4E80] border-[#BDD6F0]",
};

export function StatusBadge({ value, label }: { value: string; label?: string }) {
  const cls = BADGE_STYLES[value] ?? "bg-[#EDEAE2] text-[#525852] border-[#D8D1C4]";
  const text = (label ?? value).replace(/_/g, " ");
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${cls}`}
    >
      {text}
    </span>
  );
}

export function formatINR(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function StatTile({
  label,
  value,
  hint,
  accent = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: "default" | "terracotta" | "sage" | "amber";
}) {
  const bar =
    accent === "terracotta"
      ? "bg-[#C85A32]"
      : accent === "sage"
        ? "bg-[#1E7A56]"
        : accent === "amber"
          ? "bg-[#D9822B]"
          : "bg-[#171A18]";
  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#E4DDD0] bg-[#FFFDF9] p-5 shadow-[0_1px_0_rgba(23,26,24,0.04)]">
      <div className={`absolute left-0 top-0 h-full w-1 ${bar}`} />
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7069]">
        {label}
      </p>
      <p className="mt-2 font-mono text-2xl font-semibold text-[#171A18] tabular-nums">{value}</p>
      {hint && <p className="mt-1.5 text-xs text-[#6B7069]">{hint}</p>}
    </div>
  );
}

export function SlideDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#171A18]/45 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[#E4DDD0] bg-[#FFFDF9] shadow-2xl">
        <div className="flex items-start justify-between border-b border-[#E4DDD0] px-6 py-5">
          <div>
            <h3 className="text-lg font-bold text-[#171A18]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-[#6B7069]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E4DDD0] p-2 text-[#525852] transition hover:bg-[#F6F3EC]"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6CEC0] bg-[#FFFDF9]/70 px-6 py-12 text-center">
      <div className="mb-3 rounded-2xl border border-[#E4DDD0] bg-[#F6F3EC] p-3 text-[#C85A32]">
        {icon}
      </div>
      <h4 className="text-base font-bold text-[#171A18]">{title}</h4>
      <p className="mt-1 max-w-md text-sm text-[#6B7069]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ToastBanner({
  message,
  kind = "error",
  onDismiss,
}: {
  message: string | null;
  kind?: "error" | "success";
  onDismiss?: () => void;
}) {
  if (!message) return null;
  const styles =
    kind === "success"
      ? "border-[#BBE0CD] bg-[#E7F4ED] text-[#156243]"
      : "border-[#F0C0B2] bg-[#FBEAE5] text-[#A4381A]";
  return (
    <div
      className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium ${styles}`}
    >
      <span>{message}</span>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="ml-3 opacity-75 hover:opacity-100">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
