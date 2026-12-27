import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Laptop, ShieldAlert, ShieldCheck, Trash2, X } from "lucide-react";

import { ApiError, apiRequest } from "./api";
import { useAuth } from "./auth";
import type { SessionListResponse, SessionRevokeResponse, UserSessionOut } from "./types";
import { StatusBadge, ToastBanner, formatDate } from "./ui";

export function SecurityDevicesDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user, logout } = useAuth();
  const [sessions, setSessions] = useState<UserSessionOut[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);

  async function loadSessions() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<SessionListResponse>("/api/auth/sessions");
      setSessions(res.sessions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load login devices");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) {
      void loadSessions();
    }
  }, [open]);

  async function handleKickDevice(sess: UserSessionOut) {
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<SessionRevokeResponse>(`/api/auth/sessions/${sess.id}/revoke`, {
        method: "POST",
      });
      setNotice(res.message);
      if (sess.is_current) {
        logout();
        return;
      }
      await loadSessions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not revoke device");
    }
  }

  async function handleRevokeAll() {
    setError(null);
    try {
      await apiRequest<SessionRevokeResponse>("/api/auth/sessions/revoke-all", {
        method: "POST",
      });
      logout();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to lock all devices");
    }
  }

  async function handleDeleteAccount(e: FormEvent) {
    e.preventDefault();
    setDeleteBusy(true);
    setError(null);
    try {
      await apiRequest("/api/auth/delete-account", {
        method: "POST",
        body: {
          confirm_text: deleteConfirm.trim().toUpperCase(),
          password: deletePassword || null,
        },
      });
      logout();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete account");
    } finally {
      setDeleteBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-white/[0.1] bg-[#0C0E14] text-[#F4F5F7] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#2BE39B]" />
            <div>
              <h2 className="text-base font-bold text-[#F4F5F7]">Login Devices &amp; Sessions</h2>
              <p className="text-[11px] text-[#8A909E]">
                Single-device lock active · Kick unauthorized sessions immediately
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close login devices drawer"
            className="rounded-lg p-1.5 text-[#8A909E] hover:bg-[#171A23] hover:text-[#F4F5F7]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          <ToastBanner message={error} onDismiss={() => setError(null)} />
          <ToastBanner message={notice} kind="success" onDismiss={() => setNotice(null)} />

          <div className="rounded-2xl border border-[#2BE39B]/25 bg-[#2BE39B]/[0.07] p-4 text-xs text-[#C7F9E5]">
            Only <strong>one active device</strong> is permitted at a time. Signing in elsewhere
            automatically invalidates older sessions.
          </div>

          {loading ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6 text-center text-xs text-[#8A909E]">
              Loading login history...
            </div>
          ) : sessions.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-6 text-center text-xs text-[#8A909E]">
              No device sessions recorded yet.
            </div>
          ) : (
            <div className="space-y-3">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <Laptop className="mt-0.5 h-4 w-4 text-[#8B7CFF]" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-[#F4F5F7]">{s.device_name}</p>
                          {s.is_current && (
                            <span className="rounded-full bg-[#2BE39B]/20 px-2 py-0.5 text-[10px] font-bold uppercase text-[#2BE39B]">
                              This Device
                            </span>
                          )}
                          <StatusBadge value={s.is_active ? "active" : "cancelled"} />
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-[#8A909E]">
                          IP {s.ip_masked} · Region {s.region}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#8A909E]">
                          Last seen {formatDate(s.last_seen_at)}
                          {s.revoked_reason ? ` · ${s.revoked_reason.replace(/_/g, " ")}` : ""}
                        </p>
                      </div>
                    </div>

                    {s.is_active && (
                      <button
                        type="button"
                        onClick={() => void handleKickDevice(s)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#FF6A4D]/35 bg-[#FF6A4D]/10 px-3 py-1.5 text-xs font-semibold text-[#FF8A70] transition hover:bg-[#FF6A4D]/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{s.is_current ? "End Session" : "Kick Device"}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3 border-t border-white/[0.08] p-4">
          <button
            type="button"
            onClick={() => void handleRevokeAll()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#FF6A4D]/40 bg-[#FF6A4D]/15 px-4 py-2.5 text-xs font-bold text-[#FF8A70] transition hover:bg-[#FF6A4D]/25"
          >
            <ShieldAlert className="h-4 w-4" />
            <span>Kick &amp; Sign Out All Devices</span>
          </button>

          {!deleteOpen ? (
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#11131A] px-4 py-2 text-[11px] font-semibold text-[#8A909E] transition hover:border-[#FF6A4D]/50 hover:text-[#FF8A70]"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Delete Account &amp; Erase Data</span>
            </button>
          ) : (
            <form
              onSubmit={handleDeleteAccount}
              className="space-y-2.5 rounded-xl border border-[#FF6A4D]/40 bg-[#171A23] p-3.5"
            >
              <p className="text-xs font-bold text-[#FF8A70]">
                Permanently erase personal data &amp; deactivate account
              </p>
              {user?.auth_provider === "local" && (
                <input
                  type="password"
                  required
                  placeholder="Enter your password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  className="w-full rounded-lg border border-white/[0.1] bg-[#11131A] px-3 py-2 text-xs text-[#F4F5F7] placeholder:text-[#8A909E] focus:border-[#FF6A4D] focus-visible:outline-none"
                />
              )}
              <input
                type="text"
                required
                placeholder="Type DELETE to confirm"
                value={deleteConfirm}
                onChange={(e) => setDeleteConfirm(e.target.value)}
                className="w-full rounded-lg border border-white/[0.1] bg-[#11131A] px-3 py-2 font-mono text-xs text-[#F4F5F7] placeholder:text-[#8A909E] focus:border-[#FF6A4D] focus-visible:outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteOpen(false);
                    setDeleteConfirm("");
                    setDeletePassword("");
                  }}
                  className="flex-1 rounded-lg border border-white/[0.1] bg-[#11131A] py-2 text-xs font-semibold text-[#8A909E]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleteBusy || deleteConfirm.trim().toUpperCase() !== "DELETE"}
                  className="flex-1 rounded-lg bg-[#FF3D5A] py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {deleteBusy ? "Erasing..." : "Delete Forever"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
