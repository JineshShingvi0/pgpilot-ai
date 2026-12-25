import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { KeyRound, MailCheck, ShieldAlert, ShieldCheck, UserCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { ApiError, apiRequest } from "../shared/api";
import { useAuth } from "../shared/auth";
import type { ParentConsentResendResponse, UserRole } from "../shared/types";
import { ToastBanner } from "../shared/ui";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

function calculateAgeFromInput(dobStr: string): number | null {
  if (!dobStr) return null;
  const parts = dobStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [y, m, d] = parts;
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) {
    age -= 1;
  }
  return age;
}

function GoogleSignInSection({
  selectedRole,
  onNeedsOnboarding,
  onPendingConsent,
  onError,
}: {
  selectedRole?: UserRole;
  onNeedsOnboarding: (info: { idToken: string; email: string; fullName: string }) => void;
  onPendingConsent: (info: {
    idToken: string;
    email: string;
    fullName: string;
    parentEmailMasked: string | null;
    emailSent: boolean;
  }) => void;
  onError: (msg: string) => void;
}) {
  const { authConfig, authConfigError, reloadAuthConfig, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const btnRef = useRef<HTMLDivElement | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const clientId = authConfig?.google_client_id;
    if (!authConfig?.google_enabled || !clientId) return;

    let attempts = 0;
    const renderGsi = () => {
      const gsi = window.google?.accounts?.id;
      const el = btnRef.current;
      if (!gsi || !el) return false;
      const measured = el.parentElement?.clientWidth ?? el.clientWidth ?? 340;
      const btnWidth = Math.min(Math.max(measured, 240), 400);
      el.innerHTML = "";
      gsi.initialize({
        client_id: clientId,
        callback: async (resp) => {
          if (!resp.credential) {
            onError("Google sign-in did not return a valid credential");
            return;
          }
          setBusy(true);
          try {
            const result = await loginWithGoogle({
              id_token: resp.credential,
              role: selectedRole,
            });
            if (result.requires_parent_consent) {
              onPendingConsent({
                idToken: resp.credential,
                email: result.email ?? "",
                fullName: result.full_name ?? "Applicant",
                parentEmailMasked: result.parent_email_masked ?? null,
                emailSent: Boolean(result.consent_email_sent),
              });
            } else if (result.requires_onboarding) {
              onNeedsOnboarding({
                idToken: resp.credential,
                email: result.email ?? "",
                fullName: result.full_name ?? "PGPilot User",
              });
            } else if (result.user) {
              navigate(
                result.user.is_admin
                  ? "/admin"
                  : result.user.role === "owner"
                    ? "/owner"
                    : "/student",
                { replace: true }
              );
            }
          } catch (err) {
            onError(err instanceof ApiError ? err.message : "Google authentication failed");
          } finally {
            setBusy(false);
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

    if (renderGsi()) return;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (renderGsi() || attempts > 30) {
        window.clearInterval(timer);
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [
    authConfig,
    loginWithGoogle,
    navigate,
    onError,
    onNeedsOnboarding,
    onPendingConsent,
    selectedRole,
  ]);

  if (authConfigError) {
    return (
      <div className="rounded-xl border border-[#FF6A4D]/35 bg-[#FF6A4D]/12 px-4 py-3 text-center text-xs text-[#FF8770]">
        <p>{authConfigError}</p>
        <button type="button" onClick={reloadAuthConfig} className="mt-1.5 font-semibold underline">
          Retry Connection
        </button>
      </div>
    );
  }

  if (!authConfig) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#171A23] px-4 py-3 text-center text-xs text-[#8A909E]">
        Checking Google Identity status...
      </div>
    );
  }

  if (!authConfig.google_enabled) {
    return (
      <div className="rounded-xl border border-dashed border-white/[0.15] bg-[#171A23] px-4 py-3 text-center text-xs text-[#8A909E]">
        Google Sign-In activates once <code className="font-mono">GOOGLE_CLIENT_ID</code> is configured.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex w-full justify-center">
        <div
          ref={btnRef}
          style={{ colorScheme: "light" }}
          className={`inline-flex min-h-[42px] max-w-full items-center justify-center overflow-hidden rounded-lg border border-white/[0.12] bg-[#131314] ${
            busy ? "pointer-events-none opacity-60" : ""
          }`}
        />
      </div>
      {busy && (
        <p className="text-center text-xs font-medium text-[#2BE39B]">
          Verifying Google account...
        </p>
      )}
    </div>
  );
}

function PendingParentConsentView({
  info,
  onBack,
}: {
  info: {
    idToken?: string;
    email: string;
    password?: string;
    fullName: string;
    parentEmailMasked: string | null;
    emailSent: boolean;
  };
  onBack: () => void;
}) {
  const [resending, setResending] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleResend() {
    setResending(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<ParentConsentResendResponse>("/api/auth/parent-consent/resend", {
        method: "POST",
        body: info.idToken
          ? { id_token: info.idToken }
          : { email: info.email, password: info.password },
        skipAuth: true,
      });
      setStatusMsg(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not resend consent email");
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md space-y-5">
      <div className="rounded-[20px] border border-[#F7C547]/30 bg-[#F7C547]/10 p-6">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#F7C547]">
          <MailCheck className="h-4 w-4" />
          <span>Parental Gmail Consent Pending</span>
        </div>
        <h2 className="mt-2 text-2xl font-bold text-[#F4F5F7]">Waiting for parent approval</h2>
        <p className="mt-2 text-xs leading-relaxed text-[#C2C7D2]">
          {info.fullName} ({info.email}) is under 18. Access stays locked until a parent approves
          the consent form sent to{" "}
          <strong className="text-white">{info.parentEmailMasked ?? "their Gmail"}</strong>.
        </p>
      </div>

      {!info.emailSent && (
        <div className="rounded-xl border border-[#F7C547]/30 bg-[#171A23] p-3.5 text-xs text-[#F7C547]">
          Server email delivery is not configured yet, so the parental consent email could not be
          dispatched automatically.
        </div>
      )}

      <ToastBanner message={error} onDismiss={() => setError(null)} />
      <ToastBanner message={statusMsg} kind="success" onDismiss={() => setStatusMsg(null)} />

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onBack}
          className="rounded-xl border border-white/[0.1] bg-[#171A23] px-5 py-2.5 text-xs font-semibold text-[#F4F5F7]"
        >
          Back to Sign In
        </button>
        {(info.idToken || info.password) && (
          <button
            type="button"
            disabled={resending}
            onClick={() => void handleResend()}
            className="flex-1 rounded-xl bg-[#2BE39B] px-5 py-2.5 text-xs font-bold text-[#08100C] hover:bg-[#52F27A] disabled:opacity-60"
          >
            {resending ? "Sending..." : "Resend Consent Email"}
          </button>
        )}
      </div>
    </div>
  );
}

function GoogleOnboardingStep({
  pending,
  initialRole,
  onPendingConsent,
  onCancel,
}: {
  pending: { idToken: string; email: string; fullName: string };
  initialRole: UserRole;
  onPendingConsent: (info: {
    idToken: string;
    email: string;
    fullName: string;
    parentEmailMasked: string | null;
    emailSent: boolean;
  }) => void;
  onCancel: () => void;
}) {
  const { loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState<UserRole>(initialRole);
  const [phone, setPhone] = useState("+91");
  const [dob, setDob] = useState("");
  const [parentEmail, setParentEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const computedAge = calculateAgeFromInput(dob);
  const needsParentConsent = computedAge !== null && computedAge < 18;

  async function handleFinish(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await loginWithGoogle({
        id_token: pending.idToken,
        role,
        phone: phone.trim(),
        date_of_birth: dob,
        parent_email: needsParentConsent ? parentEmail.trim() : undefined,
      });
      if (res.requires_parent_consent) {
        onPendingConsent({
          idToken: pending.idToken,
          email: res.email ?? pending.email,
          fullName: res.full_name ?? pending.fullName,
          parentEmailMasked: res.parent_email_masked ?? null,
          emailSent: Boolean(res.consent_email_sent),
        });
      } else if (res.user) {
        navigate(
          res.user.is_admin ? "/admin" : res.user.role === "owner" ? "/owner" : "/student",
          { replace: true }
        );
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not complete signup");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-[#2BE39B]/30 bg-[#2BE39B]/10 px-4 py-3 text-xs text-[#2BE39B]">
        <div>
          <p className="font-bold">Google Identity Verified</p>
          <p className="mt-0.5 text-[#D1FAE5]">
            {pending.fullName} ({pending.email})
          </p>
        </div>
        <ShieldCheck className="h-5 w-5 shrink-0" />
      </div>

      <h2 className="text-xl font-bold text-[#F4F5F7]">Role, Phone &amp; Age Verification</h2>

      <form onSubmit={handleFinish} className="space-y-3.5">
        <ToastBanner message={error} onDismiss={() => setError(null)} />
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              { id: "owner", title: "PG Owner", desc: "Manage PGs & telemetry" },
              { id: "student", title: "Student Resident", desc: "Pay rent & log tickets" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRole(opt.id)}
              className={`rounded-xl border p-3 text-left transition ${
                role === opt.id
                  ? "border-[#2BE39B] bg-[#2BE39B]/12 text-[#F4F5F7]"
                  : "border-white/[0.08] bg-[#171A23] text-[#8A909E]"
              }`}
            >
              <p className="text-sm font-bold text-[#F4F5F7]">{opt.title}</p>
              <p className="mt-0.5 text-[11px]">{opt.desc}</p>
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
              Mobile Number
            </label>
            <input
              type="tel"
              required
              pattern="^\+?[0-9]{10,15}$"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+919876543210"
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-3.5 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
              Date of Birth
            </label>
            <input
              type="date"
              required
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-3.5 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
            />
          </div>
        </div>

        {needsParentConsent && (
          <div className="rounded-xl border border-[#F7C547]/35 bg-[#F7C547]/10 p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#F7C547]">
              <ShieldAlert className="h-4 w-4" />
              <span>Under 18 (Age {computedAge}) — Parental Gmail Consent Required</span>
            </div>
            <p className="mt-1 text-[11px] text-[#E5D3A6]">
              We will email a consent form to your parent&apos;s Gmail. Your account activates once
              they verify with Google.
            </p>
            <input
              type="email"
              required
              value={parentEmail}
              onChange={(e) => setParentEmail(e.target.value)}
              placeholder="parent.name@gmail.com"
              className="mt-2.5 w-full rounded-xl border border-[#F7C547]/40 bg-[#11131A] px-3.5 py-2 text-sm text-[#F4F5F7] focus:border-[#F7C547] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F7C547]/40"
            />
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-xs font-semibold text-[#8A909E]"
          >
            Back
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 rounded-xl bg-[#2BE39B] px-5 py-2.5 text-sm font-bold text-[#08100C] hover:bg-[#52F27A] disabled:opacity-60"
          >
            {submitting
              ? "Verifying..."
              : needsParentConsent
                ? "Send Parent Consent Form"
                : "Complete Verified Sign-Up"}
          </button>
        </div>
      </form>
    </div>
  );
}

function AuthShell({
  mode,
  children,
}: {
  mode: "login" | "register";
  children: ReactNode;
}) {
  return (
    <div className="obsidian-grid-bg min-h-screen bg-[#090A0E] px-4 py-4 text-[#F4F5F7] sm:px-8 sm:py-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#2BE39B] to-[#8B7CFF] text-xs font-extrabold text-[#090A0E]">
              PG
            </div>
            <span className="font-display text-sm font-bold tracking-tight">PGPilot AI</span>
          </div>
          <span className="rounded-full border border-white/[0.08] bg-[#11131A] px-3 py-1 text-[11px] font-semibold text-[#8A909E]">
            {mode === "login" ? "Owner & Resident Access" : "Google & Age Verified Onboarding"}
          </span>
        </div>

        <div className="grid gap-5 lg:grid-cols-12 lg:items-stretch">
          {/* Left Portfolio Preview (shows below form on mobile for fast login) */}
          <div className="order-2 flex flex-col justify-between gap-5 rounded-[24px] border border-white/[0.08] bg-[#11131A] p-5 sm:p-8 lg:order-1 lg:col-span-6">
            <div>
              <h1 className="text-2xl font-bold leading-[1.1] tracking-tight sm:text-4xl">
                Multi-PG operations,
                <br />
                <span className="text-[#2BE39B]">zero blindspots.</span>
              </h1>
              <p className="mt-2.5 max-w-md text-sm leading-relaxed text-[#8A909E]">
                Live property occupancy tracking, AI Operations Copilot, secure online rent
                checkout, and under-18 parental consent built in.
              </p>
            </div>

            {/* Portfolio Highlight Tiles */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex flex-col justify-between rounded-2xl bg-[#8B7CFF] p-4 text-white">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/80">
                  OCCUPANCY
                </span>
                <p className="font-display mt-2 text-2xl font-bold sm:mt-4">86.7%</p>
              </div>
              <div className="flex flex-col justify-between rounded-2xl bg-[#52F27A] p-4 text-[#0A0B0E]">
                <span className="text-[10px] font-bold uppercase tracking-wider">COLLECTION</span>
                <p className="font-display mt-2 text-2xl font-bold sm:mt-4">₹8.12L</p>
              </div>
              <div className="flex flex-col justify-between rounded-2xl bg-[#FF6A3D] p-4 text-white">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/85">
                  AGE GUARD
                </span>
                <p className="font-display mt-2 text-2xl font-bold sm:mt-4">18+/GM</p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#171A23] p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#F4F5F7]">Verified Access &amp; Payments</span>
                <span className="font-mono text-[#2BE39B]">Live Guard</span>
              </div>
              <svg width="100%" height="44" viewBox="0 0 360 54" className="mt-2">
                <path
                  d="M4 44 C56 40, 96 28, 148 30 C198 32, 248 14, 304 18 C328 20, 344 10, 356 8"
                  fill="none"
                  stroke="#2BE39B"
                  strokeWidth="2.4"
                />
                <circle cx="304" cy="18" r="4" fill="#2BE39B" />
              </svg>
              <p className="mt-1 text-xs text-[#8A909E]">
                Every user verifies through Google Sign-In; minors under 18 require signed Gmail
                consent from a parent before activation.
              </p>
            </div>
          </div>

          {/* Right Form Card (first on mobile) */}
          <div className="order-1 flex flex-col justify-center rounded-[24px] border border-white/[0.08] bg-[#11131A] p-5 sm:p-7 lg:order-2 lg:col-span-6">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState<{
    idToken: string;
    email: string;
    fullName: string;
  } | null>(null);
  const [consentPending, setConsentPending] = useState<{
    idToken?: string;
    email: string;
    password?: string;
    fullName: string;
    parentEmailMasked: string | null;
    emailSent: boolean;
  } | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const profile = await login(email.trim(), password);
      navigate(
        profile.is_admin ? "/admin" : profile.role === "owner" ? "/owner" : "/student",
        { replace: true }
      );
    } catch (err) {
      if (err instanceof ApiError && err.message.toLowerCase().includes("parental")) {
        setConsentPending({
          email: email.trim(),
          password,
          fullName: email.trim(),
          parentEmailMasked: null,
          emailSent: true,
        });
      } else {
        setError(err instanceof ApiError ? err.message : "Unable to sign in");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell mode="login">
      {consentPending ? (
        <PendingParentConsentView info={consentPending} onBack={() => setConsentPending(null)} />
      ) : googlePending ? (
        <GoogleOnboardingStep
          pending={googlePending}
          initialRole="student"
          onPendingConsent={(info) => {
            setGooglePending(null);
            setConsentPending(info);
          }}
          onCancel={() => setGooglePending(null)}
        />
      ) : (
        <div className="mx-auto w-full max-w-md">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#171A23] px-3 py-1 text-[11px] font-semibold text-[#2BE39B]">
            <KeyRound className="h-3.5 w-3.5" />
            <span>Sign In</span>
          </div>
          <h2 className="mt-3 text-2xl font-bold text-[#F4F5F7]">Enter your workspace</h2>
          <p className="mt-1 text-sm text-[#8A909E]">
            Continue with your verified Google account or registered credentials.
          </p>

          <div className="mt-5">
            <ToastBanner message={error} onDismiss={() => setError(null)} />
          </div>

          <div className="mt-4">
            <GoogleSignInSection
              onNeedsOnboarding={setGooglePending}
              onPendingConsent={setConsentPending}
              onError={setError}
            />
          </div>

          <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[#8A909E]">
            <div className="h-px flex-1 bg-white/[0.08]" />
            <span>or email sign in</span>
            <div className="h-px flex-1 bg-white/[0.08]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
                Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@gmail.com"
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-3 text-sm text-[#F4F5F7] placeholder-[#6B7280] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#8A909E]">
                Password
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-3 text-sm text-[#F4F5F7] placeholder-[#6B7280] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#08100C] transition hover:bg-[#52F27A] disabled:opacity-60"
            >
              {submitting ? "Signing in..." : "Enter Workspace"}
            </button>
          </form>

          <p className="mt-4 text-center text-sm text-[#8A909E]">
            New to PGPilot AI?{" "}
            <Link to="/register" className="font-semibold text-[#2BE39B] hover:underline">
              Create verified account
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}

export function RegisterPage() {
  const { authConfig, register } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState<UserRole>("owner");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("+91");
  const [dob, setDob] = useState("");
  const [parentEmail, setParentEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState<{
    idToken: string;
    email: string;
    fullName: string;
  } | null>(null);
  const [consentPending, setConsentPending] = useState<{
    idToken?: string;
    email: string;
    password?: string;
    fullName: string;
    parentEmailMasked: string | null;
    emailSent: boolean;
  } | null>(null);

  const computedAge = calculateAgeFromInput(dob);
  const needsParentConsent = computedAge !== null && computedAge < 18;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await register({
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        role,
        date_of_birth: dob,
        parent_email: needsParentConsent ? parentEmail.trim() : undefined,
      });
      if (res.requires_parent_consent) {
        setConsentPending({
          email: email.trim(),
          password,
          fullName: fullName.trim(),
          parentEmailMasked: res.parent_email_masked ?? null,
          emailSent: Boolean(res.consent_email_sent),
        });
      } else {
        navigate(
          res.user.is_admin ? "/admin" : res.user.role === "owner" ? "/owner" : "/student",
          { replace: true }
        );
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  }

  const passwordAllowed = authConfig?.password_registration_enabled ?? false;

  return (
    <AuthShell mode="register">
      {consentPending ? (
        <PendingParentConsentView info={consentPending} onBack={() => setConsentPending(null)} />
      ) : googlePending ? (
        <GoogleOnboardingStep
          pending={googlePending}
          initialRole={role}
          onPendingConsent={(info) => {
            setGooglePending(null);
            setConsentPending(info);
          }}
          onCancel={() => setGooglePending(null)}
        />
      ) : (
        <div className="mx-auto w-full max-w-md">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#171A23] px-3 py-1 text-[11px] font-semibold text-[#2BE39B]">
            <UserCheck className="h-3.5 w-3.5" />
            <span>Verified Onboarding</span>
          </div>
          <h2 className="mt-3 text-2xl font-bold text-[#F4F5F7]">Select role &amp; verify</h2>

          <div className="mt-4 grid grid-cols-2 gap-3">
            {(
              [
                { id: "owner", title: "PG Owner", desc: "Manage PGs & telemetry" },
                { id: "student", title: "Student Resident", desc: "Pay rent & log tickets" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRole(opt.id)}
                className={`rounded-xl border p-3.5 text-left transition ${
                  role === opt.id
                    ? "border-[#2BE39B] bg-[#2BE39B]/12 text-[#F4F5F7]"
                    : "border-white/[0.08] bg-[#171A23] text-[#8A909E]"
                }`}
              >
                <p className="text-sm font-bold text-[#F4F5F7]">{opt.title}</p>
                <p className="mt-0.5 text-[11px]">{opt.desc}</p>
              </button>
            ))}
          </div>

          <div className="mt-4">
            <ToastBanner message={error} onDismiss={() => setError(null)} />
          </div>

          <div className="mt-4">
            <GoogleSignInSection
              selectedRole={role}
              onNeedsOnboarding={setGooglePending}
              onPendingConsent={setConsentPending}
              onError={setError}
            />
          </div>

          {passwordAllowed ? (
            <>
              <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[#8A909E]">
                <div className="h-px flex-1 bg-white/[0.08]" />
                <span>or register with email</span>
                <div className="h-px flex-1 bg-white/[0.08]" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                  />
                  <input
                    type="tel"
                    required
                    pattern="^\+?[0-9]{10,15}$"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+919876543210"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="date"
                    required
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    aria-label="Date of birth"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password (8+ chars)"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#171A23] px-4 py-2.5 text-sm text-[#F4F5F7] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
                  />
                </div>

                {needsParentConsent && (
                  <div className="rounded-xl border border-[#F7C547]/35 bg-[#F7C547]/10 p-3.5">
                    <p className="text-xs font-bold text-[#F7C547]">
                      Under 18 (Age {computedAge}) — Parent Gmail Required
                    </p>
                    <input
                      type="email"
                      required
                      value={parentEmail}
                      onChange={(e) => setParentEmail(e.target.value)}
                      placeholder="parent@gmail.com"
                      className="mt-2 w-full rounded-xl border border-[#F7C547]/40 bg-[#11131A] px-3.5 py-2 text-sm text-[#F4F5F7] focus:border-[#F7C547] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F7C547]/40"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#2BE39B] px-5 py-3 text-sm font-bold text-[#08100C] transition hover:bg-[#52F27A] disabled:opacity-60"
                >
                  {submitting
                    ? "Submitting..."
                    : needsParentConsent
                      ? "Submit & Email Parent Consent"
                      : `Register as ${role === "owner" ? "PG Owner" : "Student"}`}
                </button>
              </form>
            </>
          ) : (
            <p className="mt-4 rounded-xl border border-white/[0.08] bg-[#171A23] p-3.5 text-center text-xs text-[#8A909E]">
              Only Google-verified sign-ups are enabled. Users under 18 require parental Gmail
              consent after choosing their role and date of birth.
            </p>
          )}

          <p className="mt-5 text-center text-sm text-[#8A909E]">
            Already verified?{" "}
            <Link to="/login" className="font-semibold text-[#2BE39B] hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}
