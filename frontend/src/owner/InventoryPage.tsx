import { useEffect, useState, type FormEvent } from "react";
import { BedDouble, Building2, Plus, Search, Wrench } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { ApiError, apiRequest, buildQuery } from "../shared/api";
import type {
  BedOut,
  GenderType,
  PaginatedResponse,
  PropertyDetailOut,
  PropertyOut,
  RoomType,
} from "../shared/types";
import {
  EmptyState,
  SlideDrawer,
  StatusBadge,
  ToastBanner,
  formatINR,
} from "../shared/ui";

export function InventoryPage() {
  const navigate = useNavigate();
  const [properties, setProperties] = useState<PropertyOut[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PropertyDetailOut | null>(null);
  const [searchQ, setSearchQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create Property drawer
  const [propDrawer, setPropDrawer] = useState(false);
  const [propForm, setPropForm] = useState({
    name: "",
    address_line: "",
    area: "",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560034",
    gender_type: "coed" as GenderType,
    default_security_deposit: "15000",
    rent_due_day: "5",
    upi_id: "",
    upi_qr_image: "",
    amenities: "wifi, laundry, meals, cctv",
  });

  // Create Room drawer
  const [roomDrawer, setRoomDrawer] = useState(false);
  const [roomForm, setRoomForm] = useState({
    room_number: "",
    floor: 1,
    room_type: "double" as RoomType,
    max_occupancy: 2,
    base_monthly_rent: "12000",
    bed_labels: "A, B",
  });

  async function loadProperties(q = searchQ) {
    setLoading(true);
    try {
      const res = await apiRequest<PaginatedResponse<PropertyOut>>(
        `/api/properties${buildQuery({ q: q.trim() || undefined, limit: 50 })}`
      );
      setProperties(res.items);
      if (res.items.length > 0 && !selectedId) {
        setSelectedId(res.items[0].id);
      } else if (res.items.length === 0) {
        setSelectedId(null);
        setDetail(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load properties");
    } finally {
      setLoading(false);
    }
  }

  async function loadDetail(propId: string) {
    try {
      const d = await apiRequest<PropertyDetailOut>(`/api/properties/${propId}`);
      setDetail(d);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load room matrix");
    }
  }

  useEffect(() => {
    void loadProperties("");
  }, []);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
    }
  }, [selectedId]);

  async function handleCreateProperty(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const created = await apiRequest<PropertyOut>("/api/properties", {
        method: "POST",
        body: {
          name: propForm.name.trim(),
          address_line: propForm.address_line.trim(),
          area: propForm.area.trim(),
          city: propForm.city.trim(),
          state: propForm.state.trim(),
          pincode: propForm.pincode.trim(),
          gender_type: propForm.gender_type,
          default_security_deposit: Number(propForm.default_security_deposit || 0),
          rent_due_day: Number(propForm.rent_due_day || 5),
          upi_id: propForm.upi_id.trim() || null,
          upi_qr_image: propForm.upi_qr_image || null,
          amenities: propForm.amenities
            .split(",")
            .map((a) => a.trim())
            .filter(Boolean),
        },
      });
      setPropDrawer(false);
      setSuccess(`Property "${created.name}" created.`);
      setSelectedId(created.id);
      await loadProperties("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create property");
    }
  }

  async function handleCreateRoom(e: FormEvent) {
    e.preventDefault();
    if (!selectedId) return;
    setError(null);
    try {
      await apiRequest(`/api/properties/${selectedId}/rooms`, {
        method: "POST",
        body: {
          room_number: roomForm.room_number.trim(),
          floor: Number(roomForm.floor),
          room_type: roomForm.room_type,
          max_occupancy: Number(roomForm.max_occupancy),
          base_monthly_rent: Number(roomForm.base_monthly_rent),
          bed_labels: roomForm.bed_labels
            .split(",")
            .map((b) => b.trim())
            .filter(Boolean),
        },
      });
      setRoomDrawer(false);
      setRoomForm({
        room_number: "",
        floor: 1,
        room_type: "double",
        max_occupancy: 2,
        base_monthly_rent: "12000",
        bed_labels: "A, B",
      });
      setSuccess("Room & beds added to floor plan.");
      await loadDetail(selectedId);
      await loadProperties();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create room");
    }
  }

  async function toggleBedMaintenance(bed: BedOut) {
    if (bed.status === "occupied") return;
    const nextStatus = bed.status === "maintenance" ? "vacant" : "maintenance";
    try {
      await apiRequest(`/api/beds/${bed.id}`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      if (selectedId) await loadDetail(selectedId);
      await loadProperties();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update bed status");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A909E]">
            Multi-Property Inventory
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[#F4F5F7]">
            Properties &amp; Spatial Bed Matrix
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setPropDrawer(true)}
          className="inline-flex items-center gap-2 rounded-full bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#090A0E] transition hover:bg-[#52F27A]"
        >
          <Plus className="h-4 w-4" />
          <span>Add PG Property</span>
        </button>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />
      <ToastBanner message={success} kind="success" onDismiss={() => setSuccess(null)} />

      {/* Property search bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadProperties(searchQ);
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8A909E]" />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search PGs by name, area, city, or amenity..."
            className="w-full rounded-xl border border-white/[0.1] bg-[#11131A] py-2.5 pl-10 pr-4 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
          />
        </div>
        <button
          type="submit"
          className="rounded-xl border border-white/[0.1] bg-[#11131A] px-4 py-2.5 text-xs font-semibold text-[#F4F5F7] hover:bg-[#1E222E]"
        >
          Search
        </button>
      </form>

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-8 text-center text-sm text-[#8A909E]">
          Loading properties...
        </div>
      ) : properties.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-6 w-6" />}
          title="No PG Properties Found"
          description="Create your first property to configure rooms, beds, and start onboarding students."
          action={
            <button
              type="button"
              onClick={() => setPropDrawer(true)}
              className="rounded-xl bg-[#2BE39B] px-4 py-2.5 text-xs font-bold text-[#090A0E]"
            >
              Add Property
            </button>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Property Selector Column */}
          <div className="space-y-2.5 lg:col-span-4">
            {properties.map((p) => {
              const active = p.id === selectedId;
              return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedId(p.id)}
                className={`w-full rounded-[20px] border p-4 text-left transition ${
                  active
                    ? "border-[#2BE39B]/50 bg-[#171A23] text-[#F4F5F7]"
                    : "border-white/[0.08] bg-[#11131A] text-[#F4F5F7] hover:border-white/20"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{p.name}</p>
                    <p className={`text-xs ${active ? "text-[#8A909E]" : "text-[#8A909E]"}`}>
                      {p.area}, {p.city}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                      active ? "bg-[#2BE39B] text-[#090A0E]" : "bg-[#171A23] text-[#F4F5F7]"
                    }`}
                  >
                    {p.occupied_beds}/{p.total_beds}
                  </span>
                </div>
                <p
                  className={`mt-2 text-[11px] font-semibold uppercase tracking-wider ${
                    active ? "text-[#8A909E]" : "text-[#8A909E]"
                  }`}
                >
                  {p.gender_type} • {p.vacant_beds} vacant
                </p>
              </button>
              );
            })}
          </div>

          {/* Spatial Room & Bed Floor Plan */}
          <div className="space-y-4 lg:col-span-8">
            {detail && (
              <div className="rounded-3xl border border-white/[0.08] bg-[#11131A] p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                  <div>
                    <h2 className="text-lg font-bold text-[#F4F5F7]">{detail.name}</h2>
                    <p className="text-xs text-[#8A909E]">
                      {detail.address_line} • {detail.total_rooms} room(s) •{" "}
                      {detail.occupancy_rate.toFixed(1)}% occupied • Deposit{" "}
                      {formatINR(detail.default_security_deposit)} • Rent due {detail.rent_due_day}th
                      {detail.upi_id ? ` • UPI: ${detail.upi_id}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRoomDrawer(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2BE39B] px-3.5 py-2 text-xs font-bold text-[#090A0E] hover:bg-[#52F27A]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Room</span>
                  </button>
                </div>

                {detail.rooms.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#8A909E]">
                    No rooms added yet. Click &ldquo;Add Room&rdquo; to create rooms and beds.
                  </div>
                ) : (
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    {detail.rooms.map((room) => (
                      <div
                        key={room.id}
                        className="rounded-2xl border border-white/[0.08] bg-[#171A23] p-4"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-mono text-sm font-bold text-[#F4F5F7]">
                              Room {room.room_number}
                            </p>
                            <p className="text-[11px] capitalize text-[#8A909E]">
                              Floor {room.floor} • {room.room_type} ({room.max_occupancy} max) •{" "}
                              {formatINR(room.base_monthly_rent)}/mo
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 space-y-2">
                          {room.beds.map((bed) => (
                            <div
                              key={bed.id}
                              className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#171A23] px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <BedDouble className="h-3.5 w-3.5 text-[#2BE39B]" />
                                  <span className="font-mono text-xs font-bold text-[#F4F5F7]">
                                    Bed {bed.bed_label}
                                  </span>
                                  <StatusBadge value={bed.status} />
                                </div>
                                <p className="mt-0.5 truncate text-[11px] text-[#8A909E]">
                                  {bed.current_student_name
                                    ? `Resident: ${bed.current_student_name}`
                                    : formatINR(bed.effective_monthly_rent)}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {bed.status === "vacant" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(`/owner/tenancies?moveInBed=${bed.id}`)
                                    }
                                    className="rounded-lg bg-[#2BE39B] px-2.5 py-1 text-[11px] font-bold text-[#090A0E] hover:bg-[#52F27A]"
                                  >
                                    Assign
                                  </button>
                                )}
                                {bed.status !== "occupied" && (
                                  <button
                                    type="button"
                                    onClick={() => void toggleBedMaintenance(bed)}
                                    title="Toggle maintenance mode"
                                    className="rounded-lg border border-white/[0.1] p-1.5 text-[#B4BAC6] hover:bg-[#171A23]"
                                  >
                                    <Wrench className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Property Drawer */}
      <SlideDrawer
        open={propDrawer}
        title="Add New PG Property"
        subtitle="Indexed automatically for fast search and analytics."
        onClose={() => setPropDrawer(false)}
      >
        <form onSubmit={handleCreateProperty} className="space-y-3.5">
          <input
            type="text"
            required
            placeholder="Property Name (e.g., PGPilot Koramangala Hive)"
            value={propForm.name}
            onChange={(e) => setPropForm((f) => ({ ...f, name: e.target.value }))}
            className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
          />
          <input
            type="text"
            required
            placeholder="Address Line"
            value={propForm.address_line}
            onChange={(e) => setPropForm((f) => ({ ...f, address_line: e.target.value }))}
            className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Area (e.g., Koramangala)"
              value={propForm.area}
              onChange={(e) => setPropForm((f) => ({ ...f, area: e.target.value }))}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            />
            <input
              type="text"
              required
              placeholder="City"
              value={propForm.city}
              onChange={(e) => setPropForm((f) => ({ ...f, city: e.target.value }))}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="State"
              value={propForm.state}
              onChange={(e) => setPropForm((f) => ({ ...f, state: e.target.value }))}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            />
            <input
              type="text"
              required
              placeholder="Pincode"
              value={propForm.pincode}
              onChange={(e) => setPropForm((f) => ({ ...f, pincode: e.target.value }))}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                Security Deposit (₹)
              </label>
              <input
                type="number"
                required
                min={0}
                value={propForm.default_security_deposit}
                onChange={(e) =>
                  setPropForm((f) => ({ ...f, default_security_deposit: e.target.value }))
                }
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                Rent Due Day (1–28)
              </label>
              <input
                type="number"
                required
                min={1}
                max={28}
                value={propForm.rent_due_day}
                onChange={(e) => setPropForm((f) => ({ ...f, rent_due_day: e.target.value }))}
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
            </div>
          </div>
          <select
            value={propForm.gender_type}
            onChange={(e) =>
              setPropForm((f) => ({ ...f, gender_type: e.target.value as GenderType }))
            }
            className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
          >
            <option value="coed">Co-Ed</option>
            <option value="male">Male Only</option>
            <option value="female">Female Only</option>
          </select>
          <input
            type="text"
            placeholder="Owner UPI ID (optional, e.g. name@okaxis)"
            value={propForm.upi_id}
            onChange={(e) => setPropForm((f) => ({ ...f, upi_id: e.target.value }))}
            className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
          />
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
              UPI QR Code Image (optional, PNG/JPG/WEBP under 500 KB)
            </label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 500 * 1024) {
                  setError("QR code image must be under 500 KB.");
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === "string") {
                    setPropForm((f) => ({ ...f, upi_qr_image: reader.result as string }));
                  }
                };
                reader.readAsDataURL(file);
              }}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-3 py-2 text-xs text-[#8A909E]"
            />
          </div>
          <input
            type="text"
            placeholder="Amenities (comma-separated)"
            value={propForm.amenities}
            onChange={(e) => setPropForm((f) => ({ ...f, amenities: e.target.value }))}
            className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#090A0E] hover:bg-[#52F27A]"
          >
            Create Property
          </button>
        </form>
      </SlideDrawer>

      {/* Create Room Drawer */}
      <SlideDrawer
        open={roomDrawer}
        title="Add Room & Beds"
        subtitle={`Adding to ${detail?.name ?? "selected property"}`}
        onClose={() => setRoomDrawer(false)}
      >
        <form onSubmit={handleCreateRoom} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">Room Number</label>
              <input
                type="text"
                required
                placeholder="101"
                value={roomForm.room_number}
                onChange={(e) => setRoomForm((f) => ({ ...f, room_number: e.target.value }))}
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">Floor</label>
              <input
                type="number"
                required
                value={roomForm.floor}
                onChange={(e) => setRoomForm((f) => ({ ...f, floor: Number(e.target.value) }))}
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">Room Type</label>
              <select
                value={roomForm.room_type}
                onChange={(e) => {
                  const rt = e.target.value as RoomType;
                  const occ = rt === "single" ? 1 : rt === "double" ? 2 : rt === "triple" ? 3 : 4;
                  setRoomForm((f) => ({ ...f, room_type: rt, max_occupancy: occ }));
                }}
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              >
                <option value="single">Single</option>
                <option value="double">Double</option>
                <option value="triple">Triple</option>
                <option value="dorm">Dorm</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                Max People Allowed
              </label>
              <input
                type="number"
                required
                min={1}
                max={12}
                value={roomForm.max_occupancy}
                onChange={(e) =>
                  setRoomForm((f) => ({ ...f, max_occupancy: Number(e.target.value) }))
                }
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                Monthly Rent (₹)
              </label>
              <input
                type="number"
                required
                min={1}
                value={roomForm.base_monthly_rent}
                onChange={(e) =>
                  setRoomForm((f) => ({ ...f, base_monthly_rent: e.target.value }))
                }
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#B4BAC6]">
                Bed Labels (comma-separated)
              </label>
              <input
                type="text"
                value={roomForm.bed_labels}
                onChange={(e) => setRoomForm((f) => ({ ...f, bed_labels: e.target.value }))}
                placeholder="A, B"
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] text-[#F4F5F7] placeholder:text-[#8A909E] px-4 py-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#090A0E] hover:bg-[#52F27A]"
          >
            Create Room & Beds
          </button>
        </form>
      </SlideDrawer>
    </div>
  );
}
