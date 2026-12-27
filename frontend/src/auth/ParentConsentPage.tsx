import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import { ApiError, apiRequest, buildQuery } from "../shared/api";
import { useAuth } from "../shared/auth";
import type {
  ParentConsentActionResponse,
  ParentConsentDetailsResponse,
} from "../shared/types";
import { ToastBanner, formatDate } from "../shared/ui";

export function ParentConsentPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const { authConfig } = useAuth();

  const [details, setDetails] = useState<ParentConsentDetailsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [parentName, setParentName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [parentGoogleToken, setParentGoogleToken] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<ParentConsentActionResponse | null>(null);

  const gsiRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!token) {
      setError("Missing parental consent token in URL.");
      setLoading(false);
      return;
    }
    apiRequest<ParentConsentDetailsResponse>(
      `/api/auth/parent-consent/verify${buildQuery({ token })}`,
      { skipAuth: true }
    )
      .then((res) => setDetails(res))
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : "Invalid or expired consent link")
      )
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    const clientId = authConfig?.google_client_id;
    if (!details?.google_verification_required || !clientId) return;

    let attempts = 0;
    const mount = () => {
      const gsi = window.google?.accounts?.id;
      const el = gsiRef.current;
      if (!gsi || !el) return false;
      const measured = el.parentElement?.clientWidth ?? el.clientWidth ?? 340;
      const btnWidth = Math.min(Math.max(measured, 240), 400);
      el.innerHTML = "";
      gsi.initialize({
        client_id: clientId,
        callback: (resp) => {
          if (resp.credential) {
            setParentGoogleToken(resp.credential);
            setError(null);
          }
        },
      });
      gsi.renderButton(el, {
        theme: "filled_black",
        size: "large",
        shape: "rectangular",
        text: "continue_with",
        width: btnWidth,
      });
      return true;
    };
    if (mount()) return;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (mount() || attempts > 30) window.clearInterval(timer);
    }, 150);
    return () => window.clearInterval(timer);
  }, [authConfig, details]);

  async function handleApprove(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<ParentConsentActionResponse>(
        "/api/auth/parent-consent/approve",
        {
          method: "POST",
          body: {
            token,
            parent_full_name: parentName.trim(),
            agreed,
            parent_google_id_token: parentGoogleToken ?? undefined,
          },
          skipAuth: true,
        }
      );
      setOutcome(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Consent approval failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReject() {
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<ParentConsentActionResponse>(
        "/api/auth/parent-consent/reject",
        {
          method: "POST",
          body: { token },
          skipAuth: true,
        }
      );
      setOutcome(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not record rejection");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="obsidian-grid-bg min-h-screen bg-[#090A0E] px-4 py-6 text-[#F4F5F7] sm:py-10">
      <div className="mx-auto max-w-xl rounded-[24px] border border-white/[0.08] bg-[#11131A] p-5 sm:p-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#2BE39B] to-[#8B7CFF] text-xs font-extrabold text-[#090A0E]">
              PG
            </div>
            <span className="font-display text-sm font-bold">PGPilot AI</span>
          </div>
          <span className="rounded-full border border-[#F7C547]/35 bg-[#F7C547]/10 px-3 py-1 text-[11px] font-semibold text-[#F7C547]">
            Parental Gmail Consent
          </span>
        </div>

        {loading ? (
          <p className="mt-8 text-center text-sm text-[#8A909E]">Validating consent token...</p>
        ) : outcome ? (
          <div className="mt-8 space-y-4">
            <div
              className={`rounded-2xl border p-6 ${
                outcome.status === "approved"
                  ? "border-[#2BE39B]/35 bg-[#2BE39B]/10 text-[#2BE39B]"
                  : "border-[#FF6A4D]/35 bg-[#FF6A4D]/12 text-[#FF8770]"
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                {outcome.status === "approved" ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                <span>Consent {outcome.status}</span>
              </div>
              <p className="mt-2 text-base font-bold text-[#F4F5F7]">{outcome.message}</p>
            </div>
            <Link
              to="/login"
              className="inline-flex rounded-xl bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#08100C]"
            >
              Go to PGPilot Sign In
            </Link>
          </div>
        ) : !details ? (
          <div className="mt-8 space-y-4">
            <ToastBanner message={error} />
            <Link to="/login" className="text-xs font-semibold text-[#2BE39B] underline">
              Return to Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleApprove} className="mt-6 space-y-5">
            <div>
              <h1 className="text-2xl font-bold text-[#F4F5F7]">
                Approve Under-18 Account Request
              </h1>
              <p className="mt-1 text-xs text-[#8A909E]">
                Expires {formatDate(details.expires_at)}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/[0.08] bg-[#171A23] p-4 text-xs">
              <div>
                <span className="text-[#8A909E]">Applicant Name</span>
                <p className="mt-0.5 font-bold text-[#F4F5F7]">{details.minor_full_name}</p>
              </div>
              <div>
                <span className="text-[#8A909E]">Age &amp; Role</span>
                <p className="mt-0.5 font-bold capitalize text-[#F4F5F7]">
                  Age {details.minor_age} · {details.minor_role}
                </p>
              </div>
              <div>
                <span className="text-[#8A909E]">Applicant Email</span>
                <p className="mt-0.5 font-mono text-[#F4F5F7]">{details.minor_email_masked}</p>
              </div>
              <div>
                <span className="text-[#8A909E]">Parent Gmail Required</span>
                <p className="mt-0.5 font-mono text-[#2BE39B]">{details.parent_email_masked}</p>
              </div>
            </div>

            <ToastBanner message={error} onDismiss={() => setError(null)} />

            {details.google_verification_required && (
              <div className="rounded-2xl border border-white/[0.08] bg-[#171A23] p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-[#F4F5F7]">
                  {parentGoogleToken ? (
                    <ShieldCheck className="h-4 w-4 text-[#2BE39B]" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-[#F7C547]" />
                  )}
                  <span>
                    {parentGoogleToken
                      ? "Parent Gmail verified with Google. Submit below to finalize."
                      : `Verify with your Gmail (${details.parent_email_masked})`}
                  </span>
                </div>
                {!parentGoogleToken && (
                  <div className="mt-3 flex justify-center">
                    <div
                      ref={gsiRef}
                      style={{ colorScheme: "light" }}
                      className="inline-flex min-h-[42px] max-w-full items-center justify-center overflow-hidden rounded-lg border border-white/[0.12] bg-[#131314]"
                    />
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
                Parent / Legal Guardian Full Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                placeholder="Rajesh Sharma"
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-[#171A23] p-3.5 text-xs text-[#C2C7D2]">
              <input
                type="checkbox"
                required
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I confirm I am the parent or legal guardian of{" "}
                <strong className="text-white">{details.minor_full_name}</strong> and consent to
                activating their PGPilot AI {details.minor_role} account.
              </span>
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleReject()}
                className="rounded-xl border border-[#FF6A4D]/35 bg-[#FF6A4D]/12 px-5 py-2.5 text-xs font-semibold text-[#FF8770]"
              >
                Decline
              </button>
              <button
                type="submit"
                disabled={
                  submitting ||
                  !agreed ||
                  (details.google_verification_required && !parentGoogleToken)
                }
                className="flex-1 rounded-xl bg-[#2BE39B] px-5 py-2.5 text-sm font-bold text-[#08100C] hover:bg-[#52F27A] disabled:opacity-50"
              >
                {submitting ? "Approving..." : "Approve & Activate Account"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
