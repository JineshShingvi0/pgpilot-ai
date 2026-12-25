import type { ReactNode } from "react";
import { X } from "lucide-react";

const BADGE_STYLES: Record<string, { chip: string; dot: string }> = {
  vacant: { chip: "bg-[#EEF7E2] text-[#2F5B12] border-[#CDE5AF]", dot: "bg-[#7BB62D]" },
  occupied: { chip: "bg-[#141513] text-[#FAF9F6] border-[#141513]", dot: "bg-[#9FD13B]" },
  reserved: { chip: "bg-[#FDF3E7] text-[#945418] border-[#F0D1AD]", dot: "bg-[#D98B5F]" },
  maintenance: { chip: "bg-[#FCEAEF] text-[#9F2643] border-[#F2BDCA]", dot: "bg-[#EB5F7B]" },
  active: { chip: "bg-[#EEF7E2] text-[#2F5B12] border-[#CDE5AF]", dot: "bg-[#7BB62D]" },
  notice_period: { chip: "bg-[#FDF3E7] text-[#945418] border-[#F0D1AD]", dot: "bg-[#D98B5F]" },
  moved_out: { chip: "bg-[#ECEAE3] text-[#5B5D56] border-[#D8D5CB]", dot: "bg-[#8E9189]" },
  paid: { chip: "bg-[#EEF7E2] text-[#2F5B12] border-[#CDE5AF]", dot: "bg-[#7BB62D]" },
  captured: { chip: "bg-[#EEF7E2] text-[#2F5B12] border-[#CDE5AF]", dot: "bg-[#7BB62D]" },
  pending: { chip: "bg-[#FDF3E7] text-[#945418] border-[#F0D1AD]", dot: "bg-[#D98B5F]" },
  partial: { chip: "bg-[#EBF2FA] text-[#1C4D82] border-[#C3D8EF]", dot: "bg-[#3B82F6]" },
  overdue: { chip: "bg-[#FCEAEF] text-[#9F2643] border-[#F2BDCA]", dot: "bg-[#EB5F7B]" },
  waived: { chip: "bg-[#ECEAE3] text-[#5B5D56] border-[#D8D5CB]", dot: "bg-[#8E9189]" },
  open: { chip: "bg-[#FCEAEF] text-[#9F2643] border-[#F2BDCA]", dot: "bg-[#EB5F7B]" },
  in_progress: { chip: "bg-[#FDF3E7] text-[#945418] border-[#F0D1AD]", dot: "bg-[#D98B5F]" },
  resolved: { chip: "bg-[#EEF7E2] text-[#2F5B12] border-[#CDE5AF]", dot: "bg-[#7BB62D]" },
  critical: { chip: "bg-[#9F2643] text-[#FFFFFF] border-[#9F2643]", dot: "bg-[#FFFFFF]" },
  high: { chip: "bg-[#FCEAEF] text-[#9F2643] border-[#F2BDCA]", dot: "bg-[#EB5F7B]" },
  medium: { chip: "bg-[#FDF3E7] text-[#945418] border-[#F0D1AD]", dot: "bg-[#D98B5F]" },
  low: { chip: "bg-[#ECEAE3] text-[#5B5D56] border-[#D8D5CB]", dot: "bg-[#8E9189]" },
  acknowledged: { chip: "bg-[#EBF2FA] text-[#1C4D82] border-[#C3D8EF]", dot: "bg-[#3B82F6]" },
};

export function StatusBadge({ value, label }: { value: string; label?: string }) {
  const style = BADGE_STYLES[value] ?? {
    chip: "bg-[#ECEAE3] text-[#5B5D56] border-[#D8D5CB]",
    dot: "bg-[#8E9189]",
  };
  const text = (label ?? value).replace(/_/g, " ");
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${style.chip}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      <span>{text}</span>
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
  delta,
  accent = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  delta?: string;
  accent?: "default" | "terracotta" | "sage" | "amber";
}) {
  const dotColor =
    accent === "terracotta"
      ? "bg-[#EB5F7B]"
      : accent === "sage"
        ? "bg-[#9FD13B]"
        : accent === "amber"
          ? "bg-[#D98B5F]"
          : "bg-[#141513]";
  return (
    <div className="flex min-h-[126px] flex-col justify-between rounded-[20px] border border-[#E3E1D8] bg-[#FAF9F6] p-4 transition hover:border-[#CBC8BC]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[#686A63]">{label}</span>
        <span className={`h-2 w-2 rounded-full ${dotColor}`} />
      </div>
      <p className="font-dot mt-2 text-3xl text-[#141513]">{value}</p>
      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#686A63]">
        <span className="truncate">{hint ?? ""}</span>
        {delta && <span className="font-mono font-semibold text-[#141513]">{delta}</span>}
      </div>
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
    <div className="fixed inset-0 z-50 flex justify-end bg-[#141513]/45 backdrop-blur-[3px]">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[#E3E1D8] bg-[#FAF9F6] shadow-2xl">
        <div className="flex items-start justify-between border-b border-[#E3E1D8] px-6 py-5">
          <div>
            <h3 className="text-lg font-bold text-[#141513]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-[#686A63]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#E3E1D8] bg-white p-2 text-[#686A63] transition hover:bg-[#F2F1EC] hover:text-[#141513]"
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
    <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-[#D3D0C4] bg-[#FAF9F6] px-6 py-12 text-center">
      <div className="mb-3 rounded-2xl border border-[#E3E1D8] bg-[#F2F1EC] p-3 text-[#141513]">
        {icon}
      </div>
      <h4 className="text-base font-bold text-[#141513]">{title}</h4>
      <p className="mt-1 max-w-md text-sm text-[#686A63]">{description}</p>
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
      ? "border-[#CDE5AF] bg-[#EEF7E2] text-[#2F5B12]"
      : "border-[#F2BDCA] bg-[#FCEAEF] text-[#9F2643]";
  return (
    <div
      className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm font-medium ${styles}`}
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
