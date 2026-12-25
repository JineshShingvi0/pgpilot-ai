import { useEffect, useState, type FormEvent } from "react";
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  MapPin,
  Navigation,
  Search,
  Send,
  Users,
  XCircle,
} from "lucide-react";

import { ApiError, apiRequest, buildQuery } from "../shared/api";
import type {
  GenderType,
  PGDiscoveryListResponse,
  PGDiscoveryOut,
  PaginatedResponse,
  RoomType,
  StayRequestOut,
} from "../shared/types";
import { EmptyState, SlideDrawer, StatusBadge, ToastBanner, formatDate, formatINR } from "../shared/ui";

export function FindPGPage() {
  const [pgs, setPgs] = useState<PGDiscoveryOut[]>([]);
  const [localities, setLocalities] = useState<string[]>([]);
  const [requests, setRequests] = useState<StayRequestOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Filters
  const [query, setQuery] = useState("");
  const [localityFilter, setLocalityFilter] = useState("");
  const [genderFilter, setGenderFilter] = useState<"" | GenderType>("");
  const [roomTypeFilter, setRoomTypeFilter] = useState<"" | RoomType>("");
  const [maxRentFilter, setMaxRentFilter] = useState("");
  const [vacantOnly, setVacantOnly] = useState(true);

  // Request Drawer
  const [selectedPG, setSelectedPG] = useState<PGDiscoveryOut | null>(null);
  const [reqRoomType, setReqRoomType] = useState<RoomType>("double");
  const [reqMoveInDate, setReqMoveInDate] = useState(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() + 3);
    return dt.toISOString().slice(0, 10);
  });
  const [reqOccupants, setReqOccupants] = useState(1);
  const [reqNotes, setReqNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function loadAll(overrides?: {
    q?: string;
    locality?: string;
    gender?: "" | GenderType;
    roomType?: "" | RoomType;
    maxRent?: string;
    vacant?: boolean;
  }) {
    setLoading(true);
    setError(null);
    const qVal = overrides?.q ?? query;
    const locVal = overrides?.locality ?? localityFilter;
    const gVal = overrides?.gender ?? genderFilter;
    const rVal = overrides?.roomType ?? roomTypeFilter;
    const mVal = overrides?.maxRent ?? maxRentFilter;
    const vVal = overrides?.vacant ?? vacantOnly;

    try {
      const [discRes, reqRes] = await Promise.all([
        apiRequest<PGDiscoveryListResponse>(
          `/api/discover/pgs${buildQuery({
            q: qVal.trim() || undefined,
            locality: locVal.trim() || undefined,
            gender_type: gVal || undefined,
            room_type: rVal || undefined,
            max_rent: mVal && Number(mVal) > 0 ? Number(mVal) : undefined,
            vacant_only: vVal,
            limit: 30,
          })}`
        ),
        apiRequest<PaginatedResponse<StayRequestOut>>("/api/requests/my?limit=30"),
      ]);
      setPgs(discRes.items);
      setLocalities(discRes.available_localities);
      setRequests(reqRes.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load available PGs");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  function openRequestDrawer(pg: PGDiscoveryOut, preferredType?: RoomType) {
    const firstOpt =
      pg.room_options.find((o) => o.room_type === preferredType) ??
      pg.room_options.find((o) => o.vacant_beds > 0) ??
      pg.room_options[0];
    setSelectedPG(pg);
    setReqRoomType(firstOpt?.room_type ?? "double");
    setReqOccupants(1);
    setReqNotes("");
  }

  function handleUseLocalityChip(loc: string) {
    const areaOnly = loc.split(",")[0]?.trim() ?? loc;
    const next = localityFilter === areaOnly ? "" : areaOnly;
    setLocalityFilter(next);
    void loadAll({ locality: next });
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    void loadAll();
  }

  async function handleSubmitRequest(e: FormEvent) {
    e.preventDefault();
    if (!selectedPG) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest<StayRequestOut>("/api/requests", {
        method: "POST",
        body: {
          property_id: selectedPG.id,
          preferred_room_type: reqRoomType,
          preferred_move_in_date: reqMoveInDate,
          occupants_count: Number(reqOccupants),
          student_notes: reqNotes.trim() || null,
        },
      });
      setSelectedPG(null);
      setSuccess(
        `Room request sent to ${selectedPG.name}. You will see the owner's update under My Room Requests.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send room request");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelRequest(requestId: string) {
    setError(null);
    try {
      await apiRequest(`/api/requests/${requestId}/cancel`, { method: "POST" });
      setSuccess("Room request cancelled.");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not cancel request");
    }
  }

  const selectedRoomOption =
    selectedPG?.room_options.find((o) => o.room_type === reqRoomType) ?? null;

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2BE39B]">
            PG Discovery
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#F4F5F7] sm:text-4xl">
            Find a PG by Locality
          </h1>
          <p className="mt-1 text-xs text-[#8A909E]">
            Compare rent, security deposit, people allowed per room, and monthly rent due dates
            before sending a room request.
          </p>
        </div>
      </section>

      <ToastBanner message={error} onDismiss={() => setError(null)} />
      <ToastBanner message={success} kind="success" onDismiss={() => setSuccess(null)} />

      {/* Search & Locality Filter Panel */}
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-5">
        <form onSubmit={handleSearchSubmit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative sm:col-span-2 lg:col-span-4">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8A909E]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search PG name, locality, city, or pincode..."
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] py-2.5 pl-10 pr-4 text-sm text-[#F4F5F7] placeholder:text-[#8A909E] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            />
          </div>

          <select
            aria-label="Room requirement"
            value={roomTypeFilter}
            onChange={(e) => {
              const val = e.target.value as "" | RoomType;
              setRoomTypeFilter(val);
              void loadAll({ roomType: val });
            }}
            className="rounded-xl border border-white/[0.1] bg-[#171A23] px-3.5 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 lg:col-span-2"
          >
            <option value="">Any Room</option>
            <option value="single">Single (1 person)</option>
            <option value="double">Double (2 people)</option>
            <option value="triple">Triple (3 people)</option>
            <option value="dorm">Dorm Sharing</option>
          </select>

          <select
            aria-label="PG gender preference"
            value={genderFilter}
            onChange={(e) => {
              const val = e.target.value as "" | GenderType;
              setGenderFilter(val);
              void loadAll({ gender: val });
            }}
            className="rounded-xl border border-white/[0.1] bg-[#171A23] px-3.5 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 lg:col-span-2"
          >
            <option value="">All Genders</option>
            <option value="coed">Co-Ed</option>
            <option value="male">Male Only</option>
            <option value="female">Female Only</option>
          </select>

          <input
            type="number"
            min={500}
            step={500}
            value={maxRentFilter}
            onChange={(e) => setMaxRentFilter(e.target.value)}
            placeholder="Max Rent (₹)"
            className="rounded-xl border border-white/[0.1] bg-[#171A23] px-3.5 py-2.5 text-sm text-[#F4F5F7] placeholder:text-[#8A909E] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 lg:col-span-2"
          />

          <button
            type="submit"
            className="rounded-xl bg-[#2BE39B] px-4 py-2.5 text-xs font-bold text-[#090A0E] transition hover:bg-[#52F27A] sm:col-span-2 lg:col-span-2"
          >
            Search PGs
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8A909E]">
              <Navigation className="h-3 w-3 text-[#2BE39B]" />
              <span>Localities:</span>
            </span>
            {localities.map((loc) => {
              const areaOnly = loc.split(",")[0]?.trim() ?? loc;
              const active = localityFilter === areaOnly;
              return (
                <button
                  key={loc}
                  type="button"
                  onClick={() => handleUseLocalityChip(loc)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    active
                      ? "border-[#2BE39B] bg-[#2BE39B] text-[#090A0E]"
                      : "border-white/[0.08] bg-[#171A23] text-[#F4F5F7] hover:border-white/25"
                  }`}
                >
                  {loc}
                </button>
              );
            })}
            {localityFilter && (
              <button
                type="button"
                onClick={() => {
                  setLocalityFilter("");
                  void loadAll({ locality: "" });
                }}
                className="text-xs font-semibold text-[#8B7CFF] hover:underline"
              >
                Clear locality
              </button>
            )}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#8A909E]">
            <input
              type="checkbox"
              checked={vacantOnly}
              onChange={(e) => {
                setVacantOnly(e.target.checked);
                void loadAll({ vacant: e.target.checked });
              }}
              className="h-3.5 w-3.5 accent-[#2BE39B]"
            />
            <span>Vacant beds only</span>
          </label>
        </div>
      </section>

      {/* PG Results Grid */}
      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-10 text-center text-sm text-[#8A909E]">
          Searching PGs...
        </div>
      ) : pgs.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-6 w-6" />}
          title="No Matching PGs Found"
          description="Try clearing the locality or rent filter, or uncheck Vacant beds only to view all listed properties."
        />
      ) : (
        <section className="grid gap-4 lg:grid-cols-2">
          {pgs.map((pg) => (
            <article
              key={pg.id}
              className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#11131A] p-6"
            >
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-[#F4F5F7]">{pg.name}</h2>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#8A909E]">
                      <MapPin className="h-3.5 w-3.5 text-[#8B7CFF]" />
                      <span>
                        {pg.area}, {pg.city} — {pg.address_line} ({pg.pincode})
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-[#8B7CFF]/35 bg-[#8B7CFF]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#C8C0FF]">
                      {pg.gender_type}
                    </span>
                    <span className="rounded-full border border-[#2BE39B]/35 bg-[#2BE39B]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#2BE39B]">
                      {pg.vacant_beds_total} vacant
                    </span>
                  </div>
                </div>

                {/* Key Terms: Rent, Deposit, Rent Due Window */}
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8A909E]">
                      Monthly Rent
                    </p>
                    <p className="mt-1 font-mono text-sm font-bold text-[#2BE39B] tabular-nums">
                      {pg.min_monthly_rent !== null
                        ? pg.min_monthly_rent === pg.max_monthly_rent
                          ? formatINR(pg.min_monthly_rent)
                          : `${formatINR(pg.min_monthly_rent)}+`
                        : "On Request"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8A909E]">
                      Security Deposit
                    </p>
                    <p className="mt-1 font-mono text-sm font-bold text-[#F4F5F7] tabular-nums">
                      {formatINR(pg.security_deposit_amount)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8A909E]">
                      Rent Due Dates
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#F7C547]">
                      <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                      <span>{pg.rent_due_window}</span>
                    </p>
                  </div>
                </div>

                {/* Room Options & People Allowed */}
                <div className="mt-4 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A909E]">
                    Room Types &amp; People Allowed
                  </p>
                  {pg.room_options.length === 0 ? (
                    <p className="text-xs text-[#8A909E]">Rooms are being configured.</p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {pg.room_options.map((opt) => (
                        <div
                          key={opt.room_type}
                          className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#171A23] px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-bold capitalize text-[#F4F5F7]">
                              {opt.room_type} Room
                            </p>
                            <p className="inline-flex items-center gap-1 text-[11px] text-[#8A909E]">
                              <Users className="h-3 w-3 text-[#8B7CFF]" />
                              <span>
                                Max {opt.people_allowed}{" "}
                                {opt.people_allowed === 1 ? "person" : "people"} allowed
                              </span>
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono font-bold text-[#F4F5F7] tabular-nums">
                              {formatINR(opt.min_monthly_rent)}/mo
                            </p>
                            <p className="text-[10px] text-[#2BE39B]">
                              {opt.vacant_beds}/{opt.total_beds} vacant
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {pg.amenities.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {pg.amenities.map((a) => (
                      <span
                        key={a}
                        className="rounded-full border border-white/[0.08] bg-[#171A23] px-2.5 py-0.5 text-[11px] capitalize text-[#8A909E]"
                      >
                        {a}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
                {pg.existing_request_status === "pending" ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F7C547]">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Request Pending Owner Approval</span>
                  </span>
                ) : pg.existing_request_status === "approved" ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2BE39B]">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Request Approved by Owner</span>
                  </span>
                ) : (
                  <span className="text-xs text-[#8A909E]">
                    Send room requirement directly to owner
                  </span>
                )}

                <button
                  type="button"
                  disabled={
                    pg.existing_request_status === "pending" || pg.room_options.length === 0
                  }
                  onClick={() => openRequestDrawer(pg)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#2BE39B] px-4 py-2 text-xs font-bold text-[#090A0E] transition hover:bg-[#52F27A] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>
                    {pg.existing_request_status === "pending" ? "Requested" : "Request Room"}
                  </span>
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {/* Sent Requests History */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6">
        <h2 className="text-base font-bold text-[#F4F5F7]">My Sent Room Requests</h2>
        {requests.length === 0 ? (
          <p className="mt-2 text-xs text-[#8A909E]">
            You have not sent any PG room requests yet.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {requests.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#171A23] p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold text-[#F4F5F7]">{r.property_name}</p>
                    <StatusBadge value={r.status} />
                  </div>
                  <p className="mt-1 text-xs text-[#8A909E]">
                    {r.property_area}, {r.property_city} •{" "}
                    <span className="capitalize">{r.preferred_room_type}</span> room (max{" "}
                    {r.people_allowed} {r.people_allowed === 1 ? "person" : "people"}) • Move-in{" "}
                    {formatDate(r.preferred_move_in_date)}
                  </p>
                  <p className="mt-1 text-xs text-[#B4BAC6]">
                    Est. Rent:{" "}
                    <span className="font-mono font-semibold text-[#2BE39B]">
                      {r.monthly_rent_estimate !== null ? formatINR(r.monthly_rent_estimate) : "—"}
                    </span>{" "}
                    • Deposit:{" "}
                    <span className="font-mono font-semibold">
                      {formatINR(r.security_deposit_amount)}
                    </span>{" "}
                    • Due: {r.rent_due_window}
                  </p>
                  {r.owner_response_note && (
                    <p className="mt-1.5 text-xs text-[#F7C547]">
                      Owner note: {r.owner_response_note}
                    </p>
                  )}
                </div>

                {r.status === "pending" && (
                  <button
                    type="button"
                    onClick={() => void handleCancelRequest(r.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-[#11131A] px-3 py-1.5 text-xs font-semibold text-[#8A909E] hover:border-[#FF6A4D] hover:text-[#FF6A4D]"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Send Request Drawer */}
      <SlideDrawer
        open={selectedPG !== null}
        title={selectedPG ? `Request Room at ${selectedPG.name}` : "Request Room"}
        subtitle={
          selectedPG
            ? `${selectedPG.area}, ${selectedPG.city} · Rent due ${selectedPG.rent_due_window}`
            : undefined
        }
        onClose={() => setSelectedPG(null)}
      >
        {selectedPG && (
          <form onSubmit={handleSubmitRequest} className="space-y-4">
            <div className="rounded-xl border border-white/[0.08] bg-[#171A23] p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#8A909E]">Security Deposit</span>
                <span className="font-mono font-bold text-[#F4F5F7]">
                  {formatINR(selectedPG.security_deposit_amount)}
                </span>
              </div>
              <div className="mt-1.5 flex justify-between">
                <span className="text-[#8A909E]">Monthly Rent Dates</span>
                <span className="font-semibold text-[#F7C547]">{selectedPG.rent_due_window}</span>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#8A909E]">
                Room Type Requirement
              </label>
              <select
                value={reqRoomType}
                onChange={(e) => setReqRoomType(e.target.value as RoomType)}
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              >
                {selectedPG.room_options.map((opt) => (
                  <option key={opt.room_type} value={opt.room_type}>
                    {opt.room_type.toUpperCase()} — Max {opt.people_allowed}{" "}
                    {opt.people_allowed === 1 ? "person" : "people"} ·{" "}
                    {formatINR(opt.min_monthly_rent)}/mo ({opt.vacant_beds} vacant)
                  </option>
                ))}
              </select>
              {selectedRoomOption && (
                <p className="mt-1 text-[11px] text-[#2BE39B]">
                  Max {selectedRoomOption.people_allowed}{" "}
                  {selectedRoomOption.people_allowed === 1 ? "person" : "people"} allowed per room ·{" "}
                  Est. {formatINR(selectedRoomOption.min_monthly_rent)}/mo
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#8A909E]">
                  Move-In Date
                </label>
                <input
                  type="date"
                  required
                  value={reqMoveInDate}
                  onChange={(e) => setReqMoveInDate(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-3.5 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#8A909E]">
                  Occupants
                </label>
                <input
                  type="number"
                  min={1}
                  max={selectedRoomOption?.people_allowed ?? 6}
                  required
                  value={reqOccupants}
                  onChange={(e) => setReqOccupants(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-3.5 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#8A909E]">
                Message to Owner (Optional)
              </label>
              <textarea
                rows={3}
                value={reqNotes}
                onChange={(e) => setReqNotes(e.target.value)}
                placeholder="Looking for quiet room near metro, vegetarian meals preferred..."
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-sm text-[#F4F5F7] placeholder:text-[#8A909E] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#090A0E] transition hover:bg-[#52F27A] disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              <span>{submitting ? "Sending Request..." : "Send Room Request to Owner"}</span>
            </button>
          </form>
        )}
      </SlideDrawer>
    </div>
  );
}
