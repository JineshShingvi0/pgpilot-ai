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
      if (!gsi || !btnRef.current) return false;
      btnRef.current.innerHTML = "";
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
              navigate(result.user.role === "owner" ? "/owner" : "/student", { replace: true });
            }
          } catch (err) {
            onError(err instanceof ApiError ? err.message : "Google authentication failed");
          } finally {
            setBusy(false);
          }
        },
      });
      gsi.renderButton(btnRef.current, {
        theme: "outline",
        size: "large",
        shape: "pill",
        text: "continue_with",
        width: 360,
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
      <div className="rounded-2xl border border-[#F2BDCA] bg-[#FCEAEF] px-4 py-3 text-center text-xs text-[#9F2643]">
        <p>{authConfigError}</p>
        <button type="button" onClick={reloadAuthConfig} className="mt-1.5 font-semibold underline">
          Retry Connection
        </button>
      </div>
    );
  }

  if (!authConfig) {
    return (
      <div className="rounded-2xl border border-[#E3E1D8] bg-[#F2F1EC] px-4 py-3 text-center text-xs text-[#686A63]">
        Checking Google Identity status...
      </div>
    );
  }

  if (!authConfig.google_enabled) {
    return (
      <div className="rounded-2xl border border-dashed border-[#D3D0C4] bg-[#F2F1EC] px-4 py-3 text-center text-xs text-[#686A63]">
        Google Sign-In activates once <code className="font-mono">GOOGLE_CLIENT_ID</code> is configured.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        ref={btnRef}
        className={`flex min-h-[44px] items-center justify-center ${busy ? "pointer-events-none opacity-60" : ""}`}
      />
      {busy && (
        <p className="text-center text-xs font-medium text-[#686A63]">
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
      <div className="signal-grad-amber rounded-[22px] p-6">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em]">
          <MailCheck className="h-4 w-4" />
          <span>Parental Gmail Consent Pending</span>
        </div>
        <h2 className="mt-2 text-2xl font-bold">Waiting for parent approval</h2>
        <p className="mt-2 text-xs leading-relaxed text-white/90">
          {info.fullName} ({info.email}) is under 18. Account access stays locked until your parent
          verifies and approves the consent form sent to{" "}
          <strong>{info.parentEmailMasked ?? "their Gmail"}</strong>.
        </p>
      </div>

      {!info.emailSent && (
        <div className="rounded-2xl border border-[#F0D1AD] bg-[#FDF3E7] p-3.5 text-xs text-[#945418]">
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
          className="rounded-full border border-[#E3E1D8] bg-[#FAF9F6] px-5 py-2.5 text-xs font-semibold text-[#141513]"
        >
          Back to Sign In
        </button>
        {(info.idToken || info.password) && (
          <button
            type="button"
            disabled={resending}
            onClick={() => void handleResend()}
            className="flex-1 rounded-full bg-[#141513] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#DF7A47] disabled:opacity-60"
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
        navigate(res.user.role === "owner" ? "/owner" : "/student", { replace: true });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not complete signup");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-[#CDE5AF] bg-[#EEF7E2] px-4 py-3 text-xs text-[#2F5B12]">
        <div>
          <p className="font-bold">Google Identity Verified</p>
          <p className="mt-0.5">
            {pending.fullName} ({pending.email})
          </p>
        </div>
        <ShieldCheck className="h-5 w-5 shrink-0" />
      </div>

      <h2 className="text-xl font-bold text-[#141513]">Role, Phone &amp; Age Verification</h2>

      <form onSubmit={handleFinish} className="space-y-3.5">
        <ToastBanner message={error} onDismiss={() => setError(null)} />
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              { id: "owner", title: "PG Owner", desc: "Manage PGs & rent signals" },
              { id: "student", title: "Student Resident", desc: "Pay rent & log tickets" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRole(opt.id)}
              className={`rounded-2xl border p-3 text-left transition ${
                role === opt.id
                  ? "border-[#141513] bg-[#141513] text-white"
                  : "border-[#E3E1D8] bg-[#FAF9F6] text-[#141513]"
              }`}
            >
              <p className="text-sm font-bold">{opt.title}</p>
              <p
                className={`mt-0.5 text-[11px] ${
                  role === opt.id ? "text-white/75" : "text-[#686A63]"
                }`}
              >
                {opt.desc}
              </p>
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#686A63]">
              Mobile Number
            </label>
            <input
              type="tel"
              required
              pattern="^\+?[0-9]{10,15}$"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+919876543210"
              className="w-full rounded-xl border border-[#E3E1D8] bg-white px-3.5 py-2.5 text-sm focus:border-[#141513] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141513]/30"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#686A63]">
              Date of Birth
            </label>
            <input
              type="date"
              required
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className="w-full rounded-xl border border-[#E3E1D8] bg-white px-3.5 py-2.5 text-sm focus:border-[#141513] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141513]/30"
            />
          </div>
        </div>

        {needsParentConsent && (
          <div className="rounded-2xl border border-[#F0D1AD] bg-[#FDF3E7] p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#945418]">
              <ShieldAlert className="h-4 w-4" />
              <span>Under 18 Detected (Age {computedAge}) — Parental Gmail Consent Required</span>
            </div>
            <p className="mt-1 text-[11px] text-[#945418]">
              We will email a consent form to your parent&apos;s Gmail. Your account activates as
              soon as they approve via their Google account.
            </p>
            <input
              type="email"
              required
              value={parentEmail}
              onChange={(e) => setParentEmail(e.target.value)}
              placeholder="parent.name@gmail.com"
              className="mt-2.5 w-full rounded-xl border border-[#E5B883] bg-white px-3.5 py-2 text-sm focus:border-[#141513] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141513]/30"
            />
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border border-[#E3E1D8] px-4 py-2.5 text-xs font-semibold text-[#686A63]"
          >
            Back
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 rounded-full bg-[#141513] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#DF7A47] disabled:opacity-60"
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
    <div className="min-h-screen bg-[#F2F1EC] px-4 py-6 text-[#141513] sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        {/* Minimal Editorial Top Masthead */}
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#141513] text-xs font-extrabold text-white">
              PG
            </div>
            <span className="font-display text-sm font-bold tracking-tight">PGPilot Vitals</span>
          </div>
          <span className="rounded-full border border-[#E3E1D8] bg-[#FAF9F6] px-3 py-1 text-[11px] font-semibold text-[#686A63]">
            {mode === "login" ? "Verified Workspace Entry" : "Age & Google Verified Onboarding"}
          </span>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Tactile Signal Matrix Editorial Showcase */}
          <div className="flex flex-col justify-between gap-6 rounded-[28px] border border-[#E3E1D8] bg-[#FAF9F6] p-7 sm:p-10 lg:col-span-6">
            <div>
              <h1 className="text-3xl font-bold leading-[1.08] tracking-tight sm:text-5xl">
                Your PG ecosystem,
                <br />
                read as live signals.
              </h1>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-[#686A63]">
                Verified Google identity, server-side age &amp; parental Gmail consent checks,
                spatial bed tracking, and HMAC-verified Razorpay collections.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-2xl border border-[#E3E1D8] bg-[#F2F1EC] p-3.5">
                <div className="flex items-center justify-between text-[10px] font-semibold text-[#686A63]">
                  <span>Occupancy</span>
                  <span className="h-2 w-2 rounded-full bg-[#9FD13B]" />
                </div>
                <p className="font-dot mt-2 text-2xl text-[#141513]">86.7%</p>
              </div>
              <div className="rounded-2xl border border-[#E3E1D8] bg-[#F2F1EC] p-3.5">
                <div className="flex items-center justify-between text-[10px] font-semibold text-[#686A63]">
                  <span>Identity</span>
                  <span className="h-2 w-2 rounded-full bg-[#D98B5F]" />
                </div>
                <p className="font-dot mt-2 text-2xl text-[#141513]">18+/GM</p>
              </div>
              <div className="rounded-2xl border border-[#E3E1D8] bg-[#F2F1EC] p-3.5">
                <div className="flex items-center justify-between text-[10px] font-semibold text-[#686A63]">
                  <span>Checkout</span>
                  <span className="h-2 w-2 rounded-full bg-[#9FD13B]" />
                </div>
                <p className="font-dot mt-2 text-2xl text-[#141513]">HMAC</p>
              </div>
            </div>

            <div className="signal-grad-amber rounded-[22px] p-6">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em]">
                <span>VERIFIED ACCESS PROTOCOL</span>
                <span className="rounded-full bg-white/20 px-2.5 py-0.5">Live Guard</span>
              </div>
              <p className="mt-3 text-sm font-semibold leading-relaxed">
                Zero fake accounts: every user verifies through Google Sign-In, and applicants
                under 18 require signed Gmail consent from a parent before activation.
              </p>
            </div>
          </div>

          {/* Right Form Surface */}
          <div className="flex flex-col justify-center rounded-[28px] border border-[#E3E1D8] bg-[#FAF9F6] p-7 sm:p-10 lg:col-span-6">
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
      navigate(profile.role === "owner" ? "/owner" : "/student", { replace: true });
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
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F1EC] px-3 py-1 text-[11px] font-semibold text-[#141513]">
            <KeyRound className="h-3.5 w-3.5 text-[#DF7A47]" />
            <span>Sign In</span>
          </div>
          <h2 className="mt-3 text-2xl font-bold text-[#141513]">Enter your workspace</h2>
          <p className="mt-1 text-sm text-[#686A63]">
            Continue with your verified Google account or registered email.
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

          <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[#686A63]">
            <div className="h-px flex-1 bg-[#E3E1D8]" />
            <span>or email sign in</span>
            <div className="h-px flex-1 bg-[#E3E1D8]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#686A63]">
                Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@gmail.com"
                className="w-full rounded-xl border border-[#E3E1D8] bg-white px-4 py-3 text-sm focus:border-[#141513] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141513]/30"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#686A63]">
                Password
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#E3E1D8] bg-white px-4 py-3 text-sm focus:border-[#141513] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141513]/30"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-[#141513] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#DF7A47] disabled:opacity-60"
            >
              {submitting ? "Signing in..." : "Enter Workspace"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[#686A63]">
            New to PGPilot Vitals?{" "}
            <Link to="/register" className="font-semibold text-[#141513] underline">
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
        navigate(res.user.role === "owner" ? "/owner" : "/student", { replace: true });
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
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F1EC] px-3 py-1 text-[11px] font-semibold text-[#141513]">
            <UserCheck className="h-3.5 w-3.5 text-[#DF7A47]" />
            <span>Verified Onboarding</span>
          </div>
          <h2 className="mt-3 text-2xl font-bold text-[#141513]">Select role &amp; verify</h2>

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
                className={`rounded-2xl border p-3.5 text-left transition ${
                  role === opt.id
                    ? "border-[#141513] bg-[#141513] text-white"
                    : "border-[#E3E1D8] bg-white text-[#141513]"
                }`}
              >
                <p className="text-sm font-bold">{opt.title}</p>
                <p
                  className={`mt-0.5 text-[11px] ${
                    role === opt.id ? "text-white/75" : "text-[#686A63]"
                  }`}
                >
                  {opt.desc}
                </p>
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
              <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[#686A63]">
                <div className="h-px flex-1 bg-[#E3E1D8]" />
                <span>or register with email</span>
                <div className="h-px flex-1 bg-[#E3E1D8]" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full rounded-xl border border-[#E3E1D8] bg-white px-4 py-2.5 text-sm focus:border-[#141513] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141513]/30"
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email"
                    className="w-full rounded-xl border border-[#E3E1D8] bg-white px-4 py-2.5 text-sm focus:border-[#141513] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141513]/30"
                  />
                  <input
                    type="tel"
                    required
                    pattern="^\+?[0-9]{10,15}$"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+919876543210"
                    className="w-full rounded-xl border border-[#E3E1D8] bg-white px-4 py-2.5 text-sm focus:border-[#141513] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141513]/30"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="date"
                    required
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    aria-label="Date of birth"
                    className="w-full rounded-xl border border-[#E3E1D8] bg-white px-4 py-2.5 text-sm focus:border-[#141513] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141513]/30"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password (8+ chars)"
                    className="w-full rounded-xl border border-[#E3E1D8] bg-white px-4 py-2.5 text-sm focus:border-[#141513] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141513]/30"
                  />
                </div>

                {needsParentConsent && (
                  <div className="rounded-2xl border border-[#F0D1AD] bg-[#FDF3E7] p-3.5">
                    <p className="text-xs font-bold text-[#945418]">
                      Under 18 (Age {computedAge}) — Parent Gmail Required
                    </p>
                    <input
                      type="email"
                      required
                      value={parentEmail}
                      onChange={(e) => setParentEmail(e.target.value)}
                      placeholder="parent@gmail.com"
                      className="mt-2 w-full rounded-xl border border-[#E5B883] bg-white px-3.5 py-2 text-sm focus:border-[#141513] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141513]/30"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-full bg-[#141513] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#DF7A47] disabled:opacity-60"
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
            <p className="mt-4 rounded-2xl border border-[#E3E1D8] bg-[#F2F1EC] p-3.5 text-center text-xs text-[#686A63]">
              Only Google-verified sign-ups are enabled. Users under 18 require parental Gmail
              consent after choosing their role and date of birth.
            </p>
          )}

          <p className="mt-5 text-center text-sm text-[#686A63]">
            Already verified?{" "}
            <Link to="/login" className="font-semibold text-[#141513] underline">
              Sign in
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}
