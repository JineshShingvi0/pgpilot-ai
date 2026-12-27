import type { ReactNode } from "react";
import { X } from "lucide-react";

const BADGE_STYLES: Record<string, { chip: string; dot: string }> = {
  vacant: { chip: "bg-[#2BE39B]/15 text-[#2BE39B] border-[#2BE39B]/30", dot: "bg-[#2BE39B]" },
  occupied: { chip: "bg-[#8B7CFF]/15 text-[#B4A9FF] border-[#8B7CFF]/30", dot: "bg-[#8B7CFF]" },
  reserved: { chip: "bg-[#F7C547]/15 text-[#F7C547] border-[#F7C547]/30", dot: "bg-[#F7C547]" },
  maintenance: { chip: "bg-[#FF6A4D]/15 text-[#FF6A4D] border-[#FF6A4D]/30", dot: "bg-[#FF6A4D]" },
  active: { chip: "bg-[#2BE39B]/15 text-[#2BE39B] border-[#2BE39B]/30", dot: "bg-[#2BE39B]" },
  notice_period: { chip: "bg-[#F7C547]/15 text-[#F7C547] border-[#F7C547]/30", dot: "bg-[#F7C547]" },
  moved_out: { chip: "bg-white/5 text-[#8A909E] border-white/10", dot: "bg-[#8A909E]" },
  paid: { chip: "bg-[#2BE39B]/15 text-[#2BE39B] border-[#2BE39B]/30", dot: "bg-[#2BE39B]" },
  captured: { chip: "bg-[#2BE39B]/15 text-[#2BE39B] border-[#2BE39B]/30", dot: "bg-[#2BE39B]" },
  pending: { chip: "bg-[#F7C547]/15 text-[#F7C547] border-[#F7C547]/30", dot: "bg-[#F7C547]" },
  partial: { chip: "bg-[#8B7CFF]/15 text-[#B4A9FF] border-[#8B7CFF]/30", dot: "bg-[#8B7CFF]" },
  overdue: { chip: "bg-[#FF6A4D]/15 text-[#FF6A4D] border-[#FF6A4D]/30", dot: "bg-[#FF6A4D]" },
  waived: { chip: "bg-white/5 text-[#8A909E] border-white/10", dot: "bg-[#8A909E]" },
  open: { chip: "bg-[#FF6A4D]/15 text-[#FF6A4D] border-[#FF6A4D]/30", dot: "bg-[#FF6A4D]" },
  in_progress: { chip: "bg-[#F7C547]/15 text-[#F7C547] border-[#F7C547]/30", dot: "bg-[#F7C547]" },
  resolved: { chip: "bg-[#2BE39B]/15 text-[#2BE39B] border-[#2BE39B]/30", dot: "bg-[#2BE39B]" },
  critical: { chip: "bg-[#FF3D5A] text-white border-[#FF3D5A]", dot: "bg-white" },
  high: { chip: "bg-[#FF6A4D]/18 text-[#FF7D63] border-[#FF6A4D]/35", dot: "bg-[#FF6A4D]" },
  medium: { chip: "bg-[#F7C547]/15 text-[#F7C547] border-[#F7C547]/30", dot: "bg-[#F7C547]" },
  low: { chip: "bg-white/5 text-[#8A909E] border-white/10", dot: "bg-[#8A909E]" },
  acknowledged: { chip: "bg-[#8B7CFF]/15 text-[#B4A9FF] border-[#8B7CFF]/30", dot: "bg-[#8B7CFF]" },
};

export function StatusBadge({ value, label }: { value: string; label?: string }) {
  const style = BADGE_STYLES[value] ?? {
    chip: "bg-white/5 text-[#8A909E] border-white/10",
    dot: "bg-[#8A909E]",
  };
  const text = (label ?? value).replace(/_/g, " ");
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${style.chip}`}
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
  accent?: "default" | "terracotta" | "sage" | "amber" | "violet";
}) {
  const dotColor =
    accent === "terracotta"
      ? "bg-[#FF6A4D]"
      : accent === "sage"
        ? "bg-[#2BE39B]"
        : accent === "amber"
          ? "bg-[#F7C547]"
          : "bg-[#8B7CFF]";
  const deltaColor =
    accent === "terracotta"
      ? "text-[#FF6A4D]"
      : accent === "amber"
        ? "text-[#F7C547]"
        : accent === "violet"
          ? "text-[#B6ACFF]"
          : "text-[#2BE39B]";
  return (
    <div className="flex flex-col justify-between rounded-[18px] border border-white/[0.08] bg-[#11131A] p-5 transition hover:border-white/[0.16]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#8A909E]">{label}</span>
        <span className={`h-2 w-2 rounded-full ${dotColor}`} />
      </div>
      <div className="mt-2.5 flex items-baseline gap-2.5">
        <p className="font-display text-2xl font-bold text-[#F4F5F7] tabular-nums">{value}</p>
        {delta && <span className={`font-mono text-xs font-semibold ${deltaColor}`}>{delta}</span>}
      </div>
      {hint && <p className="mt-1.5 text-xs text-[#8A909E]">{hint}</p>}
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
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-white/[0.08] bg-[#11131A] text-[#F4F5F7] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-4 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-[#F4F5F7]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-[#8A909E]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#171A23] text-[#8A909E] transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/50"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 pb-8 sm:px-6 sm:py-5">{children}</div>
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
    <div className="flex flex-col items-center justify-center rounded-[20px] border border-dashed border-white/[0.12] bg-[#11131A] px-6 py-12 text-center">
      <div className="mb-3 rounded-2xl border border-white/[0.08] bg-[#171A23] p-3 text-[#2BE39B]">
        {icon}
      </div>
      <h4 className="text-base font-bold text-[#F4F5F7]">{title}</h4>
      <p className="mt-1 max-w-md text-sm text-[#8A909E]">{description}</p>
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
      ? "border-[#2BE39B]/30 bg-[#2BE39B]/10 text-[#2BE39B]"
      : "border-[#FF6A4D]/35 bg-[#FF6A4D]/12 text-[#FF8770]";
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
