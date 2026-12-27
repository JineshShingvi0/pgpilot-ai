import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, Compass, Search, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { apiRequest } from "./api";
import type { PaginatedResponse, PropertyOut, TenancyOut } from "./types";

interface PaletteItem {
  kind: "Page" | "Property" | "Resident";
  label: string;
  hint: string;
  to: string;
}

const OWNER_PAGES: PaletteItem[] = [
  { kind: "Page", label: "Overview", hint: "Occupancy, collections & live alerts", to: "/owner" },
  { kind: "Page", label: "Properties & Beds", hint: "Rooms, bed matrix & UPI QR setup", to: "/owner/inventory" },
  { kind: "Page", label: "Move-In / Out", hint: "Room requests & resident lifecycle", to: "/owner/tenancies" },
  { kind: "Page", label: "Rent & Receipts", hint: "Ledger, UPI verifications & receipts", to: "/owner/payments" },
  { kind: "Page", label: "Complaints", hint: "Maintenance tickets & room history", to: "/owner/complaints" },
  { kind: "Page", label: "AI Copilot", hint: "Natural-language portfolio queries", to: "/owner/ai" },
  { kind: "Page", label: "Risk Centre", hint: "Vacancy, payment & maintenance risks", to: "/owner/alerts" },
  { kind: "Page", label: "Weekly Reports", hint: "Automated executive briefings", to: "/owner/reports" },
];

const STUDENT_PAGES: PaletteItem[] = [
  { kind: "Page", label: "My Stay Pass", hint: "Room allocation & move-out notice", to: "/student" },
  { kind: "Page", label: "Find a PG", hint: "Search PGs by locality & request rooms", to: "/student/discover" },
  { kind: "Page", label: "Rent & Receipts", hint: "Pay online, scan UPI QR & receipts", to: "/student/payments" },
  { kind: "Page", label: "Maintenance", hint: "Log & track repair tickets", to: "/student/complaints" },
];

export function CommandPalette({
  role,
  isAdmin = false,
  open,
  onClose,
}: {
  role: "owner" | "student";
  isAdmin?: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [properties, setProperties] = useState<PropertyOut[]>([]);
  const [tenancies, setTenancies] = useState<TenancyOut[]>([]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (!open || role !== "owner") return;
    let cancelled = false;
    Promise.all([
      apiRequest<PaginatedResponse<PropertyOut>>("/api/properties?limit=30"),
      apiRequest<PaginatedResponse<TenancyOut>>("/api/tenancies?limit=30"),
    ])
      .then(([propRes, tenRes]) => {
        if (!cancelled) {
          setProperties(propRes.items);
          setTenancies(tenRes.items);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, role]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const pages = role === "owner" ? [...OWNER_PAGES] : [...STUDENT_PAGES];
    if (isAdmin) {
      pages.push({
        kind: "Page",
        label: "Founder Admin",
        hint: "Platform telemetry, security audit logs & monetization",
        to: "/admin",
      });
    }
    if (role !== "owner") return pages;

    const propItems: PaletteItem[] = properties.map((p) => ({
      kind: "Property",
      label: p.name,
      hint: `${p.area}, ${p.city} · ${p.occupied_beds}/${p.total_beds} beds`,
      to: "/owner/inventory",
    }));

    const residentItems: PaletteItem[] = tenancies
      .filter((t) => t.status === "active" || t.status === "notice_period")
      .map((t) => ({
        kind: "Resident",
        label: t.student_name ?? "Resident",
        hint: `${t.property_name} · Room ${t.room_number} Bed ${t.bed_label}`,
        to: "/owner/tenancies",
      }));

    return [...pages, ...propItems, ...residentItems];
  }, [isAdmin, properties, role, tenancies]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return allItems.slice(0, 8);
    return allItems
      .filter(
        (item) =>
          item.label.toLowerCase().includes(needle) ||
          item.hint.toLowerCase().includes(needle) ||
          item.kind.toLowerCase().includes(needle)
      )
      .slice(0, 10);
  }, [allItems, query]);

  useEffect(() => {
    setActive(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((prev) => (results.length ? (prev + 1) % results.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((prev) => (results.length ? (prev - 1 + results.length) % results.length : 0));
      } else if (e.key === "Enter" && results[active]) {
        e.preventDefault();
        navigate(results[active].to);
        onClose();
        setQuery("");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, navigate, onClose, open, results]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-xs">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="Close quick search"
        onClick={onClose}
      />
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-white/[0.12] bg-[#11131A] text-[#F4F5F7] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-white/[0.08] px-4">
          <Search className="h-4 w-4 text-[#8A909E]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              role === "owner"
                ? "Jump to pages, PG properties, or active residents..."
                : "Jump to My Stay Pass, Find a PG, Rent, or Maintenance..."
            }
            className="h-13 w-full bg-transparent text-sm text-[#F4F5F7] placeholder:text-[#8A909E] focus-visible:outline-none"
            aria-label="Quick search"
          />
          <kbd className="hidden rounded-md border border-white/[0.1] bg-[#171A23] px-2 py-0.5 font-mono text-[10px] text-[#8A909E] sm:inline-block">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#8A909E]">
              No matching pages, properties, or residents found.
            </p>
          ) : (
            results.map((item, idx) => {
              const Icon =
                item.kind === "Property"
                  ? Building2
                  : item.kind === "Resident"
                    ? UserRound
                    : Compass;
              return (
                <button
                  key={`${item.kind}-${item.label}-${idx}`}
                  type="button"
                  onMouseEnter={() => setActive(idx)}
                  onClick={() => {
                    navigate(item.to);
                    onClose();
                    setQuery("");
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    idx === active
                      ? "bg-[#2BE39B]/15 text-[#F4F5F7]"
                      : "text-[#B4BAC6] hover:bg-white/[0.04]"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      idx === active ? "text-[#2BE39B]" : "text-[#8A909E]"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#F4F5F7]">{item.label}</p>
                    <p className="truncate text-[11px] text-[#8A909E]">{item.hint}</p>
                  </div>
                  <span className="rounded-md border border-white/[0.08] bg-[#171A23] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#8A909E]">
                    {item.kind}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
