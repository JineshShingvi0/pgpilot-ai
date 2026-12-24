import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Building2, KeyRound, ShieldCheck, Sparkles, UserCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { ApiError } from "../shared/api";
import { useAuth } from "../shared/auth";
import type { UserRole } from "../shared/types";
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

function GoogleSignInSection({
  selectedRole,
  onNeedsOnboarding,
  onError,
}: {
  selectedRole?: UserRole;
  onNeedsOnboarding: (info: { idToken: string; email: string; fullName: string }) => void;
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
            if (result.requires_onboarding) {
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
  }, [authConfig, loginWithGoogle, navigate, onError, onNeedsOnboarding, selectedRole]);

  if (authConfigError) {
    return (
      <div className="rounded-xl border border-[#F0C0B2] bg-[#FBEAE5] px-4 py-3 text-center text-xs text-[#A4381A]">
        <p>{authConfigError}</p>
        <button
          type="button"
          onClick={reloadAuthConfig}
          className="mt-1.5 font-semibold underline"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  if (!authConfig) {
    return (
      <div className="rounded-xl border border-[#E4DDD0] bg-[#FBF9F4] px-4 py-3 text-center text-xs text-[#6B7069]">
        Loading Google Sign-In...
      </div>
    );
  }

  if (!authConfig.google_enabled) {
    return (
      <div className="rounded-xl border border-dashed border-[#D8D1C4] bg-[#FBF9F4] px-4 py-3 text-center text-xs text-[#6B7069]">
        Google Sign-In activates automatically once <code className="font-mono">GOOGLE_CLIENT_ID</code> is set in <code className="font-mono">.env</code> and the backend is restarted.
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
        <p className="text-center text-xs font-medium text-[#6B7069]">
          Verifying Google account...
        </p>
      )}
    </div>
  );
}

function GoogleOnboardingStep({
  pending,
  initialRole,
  onCancel,
}: {
  pending: { idToken: string; email: string; fullName: string };
  initialRole: UserRole;
  onCancel: () => void;
}) {
  const { loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState<UserRole>(initialRole);
  const [phone, setPhone] = useState("+91");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleFinish(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await loginWithGoogle({
        id_token: pending.idToken,
        role,
        phone: phone.trim(),
      });
      if (res.user) {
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
      <div className="rounded-2xl border border-[#BBE0CD] bg-[#E7F4ED] p-4 text-xs text-[#156243]">
        <p className="font-bold">Google Email Verified</p>
        <p className="mt-0.5">
          {pending.fullName} ({pending.email})
        </p>
      </div>

      <h2 className="text-xl font-bold text-[#171A18]">Confirm Role & Phone Number</h2>
      <form onSubmit={handleFinish} className="space-y-4">
        <ToastBanner message={error} onDismiss={() => setError(null)} />
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              { id: "owner", title: "PG Owner", desc: "Manage PGs & collections" },
              { id: "student", title: "Student Resident", desc: "Pay rent & log tickets" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRole(opt.id)}
              className={`rounded-2xl border p-3 text-left transition ${
                role === opt.id
                  ? "border-[#C85A32] bg-[#FDF2ED]"
                  : "border-[#E4DDD0] bg-[#FBF9F4]"
              }`}
            >
              <p className="text-sm font-bold text-[#171A18]">{opt.title}</p>
              <p className="mt-0.5 text-[11px] text-[#6B7069]">{opt.desc}</p>
            </button>
          ))}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#525852]">
            Mobile Number (for rent receipts & Razorpay)
          </label>
          <input
            type="tel"
            required
            pattern="^\+?[0-9]{10,15}$"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+919876543210"
            className="w-full rounded-xl border border-[#DDD5C7] bg-[#FBF9F4] px-4 py-2.5 text-sm outline-none focus:border-[#C85A32]"
          />
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[#DDD5C7] px-4 py-2.5 text-xs font-semibold text-[#525852]"
          >
            Back
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 rounded-xl bg-[#C85A32] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#AE4A26] disabled:opacity-60"
          >
            {submitting ? "Creating Verified Account..." : "Complete Verified Sign-Up"}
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
    <div className="architectural-grid min-h-screen bg-[#F6F3EC] px-4 py-8 sm:px-8">
      <div className="mx-auto grid max-w-6xl overflow-hidden rounded-3xl border border-[#DFD7C8] bg-[#FFFDF9] shadow-[0_24px_60px_-24px_rgba(23,26,24,0.18)] lg:grid-cols-12">
        <div className="relative flex flex-col justify-between bg-[#14211D] p-8 text-[#F6F3EC] sm:p-11 lg:col-span-5">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium tracking-wide text-[#E7C6B6]">
              <Sparkles className="h-3.5 w-3.5 text-[#E37C54]" />
              <span>AI-Powered Multi-PG Operations</span>
            </div>
            <h1 className="mt-6 text-3xl font-extrabold leading-tight sm:text-4xl">
              PGPilot <span className="text-[#E37C54]">AI</span>
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#C2CBC6]">
              One calm architectural workspace for PG portfolio owners and student residents —
              live bed telemetry, verified Razorpay collections, and SQL-grounded AI insights.
            </p>
          </div>

          <div className="mt-10 space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-[#C85A32]/20 p-2 text-[#E37C54]">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Spatial Bed Matrix</p>
                  <p className="text-xs text-[#A5B0AA]">
                    Atomic move-in, deposit ledger & instant bed release
                  </p>
                </div>
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-[#1E7A56]/25 p-2 text-[#6AD1A3]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Verified Google Identity & Payments</p>
                  <p className="text-xs text-[#A5B0AA]">
                    Cryptographically verified Google accounts & HMAC Razorpay checkout
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="mt-8 text-[11px] uppercase tracking-[0.14em] text-[#839089]">
            {mode === "login"
              ? "Role-Isolated Access • Google + JWT RBAC"
              : "Verified Owner & Student Onboarding"}
          </p>
        </div>

        <div className="flex flex-col justify-center p-7 sm:p-12 lg:col-span-7">{children}</div>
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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const profile = await login(email.trim(), password);
      navigate(profile.role === "owner" ? "/owner" : "/student", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell mode="login">
      {googlePending ? (
        <GoogleOnboardingStep
          pending={googlePending}
          initialRole="student"
          onCancel={() => setGooglePending(null)}
        />
      ) : (
        <div className="mx-auto w-full max-w-md">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#C85A32]">
            <KeyRound className="h-3.5 w-3.5" />
            <span>Sign In</span>
          </div>
          <h2 className="mt-2 text-2xl font-bold text-[#171A18]">Welcome back to PGPilot</h2>
          <p className="mt-1 text-sm text-[#6B7069]">
            Sign in with your verified Google account or registered credentials.
          </p>

          <div className="mt-5">
            <ToastBanner message={error} onDismiss={() => setError(null)} />
          </div>

          <div className="mt-4">
            <GoogleSignInSection
              onNeedsOnboarding={setGooglePending}
              onError={setError}
            />
          </div>

          <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[#8C9089]">
            <div className="h-px flex-1 bg-[#E4DDD0]" />
            <span>or email sign in</span>
            <div className="h-px flex-1 bg-[#E4DDD0]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#525852]">
                Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[#DDD5C7] bg-[#FBF9F4] px-4 py-3 text-sm outline-none transition focus:border-[#C85A32] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#525852]">
                Password
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#DDD5C7] bg-[#FBF9F4] px-4 py-3 text-sm outline-none transition focus:border-[#C85A32] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#171A18] px-5 py-3 text-sm font-semibold text-[#F6F3EC] transition hover:bg-[#C85A32] disabled:opacity-60"
            >
              {submitting ? "Signing in..." : "Enter Workspace"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[#6B7069]">
            New to PGPilot AI?{" "}
            <Link to="/register" className="font-semibold text-[#C85A32] hover:underline">
              Create an account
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
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState<{
    idToken: string;
    email: string;
    fullName: string;
  } | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const profile = await register({
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        role,
      });
      navigate(profile.role === "owner" ? "/owner" : "/student", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  }

  const passwordAllowed = authConfig?.password_registration_enabled ?? false;

  return (
    <AuthShell mode="register">
      {googlePending ? (
        <GoogleOnboardingStep
          pending={googlePending}
          initialRole={role}
          onCancel={() => setGooglePending(null)}
        />
      ) : (
        <div className="mx-auto w-full max-w-md">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#C85A32]">
            <UserCheck className="h-3.5 w-3.5" />
            <span>Create Verified Account</span>
          </div>
          <h2 className="mt-2 text-2xl font-bold text-[#171A18]">Choose your workspace role</h2>

          <div className="mt-4 grid grid-cols-2 gap-3">
            {(
              [
                { id: "owner", title: "PG Owner", desc: "Manage PGs, rent & AI insights" },
                { id: "student", title: "Student Resident", desc: "Pay rent, receipts & tickets" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRole(opt.id)}
                className={`rounded-2xl border p-3.5 text-left transition ${
                  role === opt.id
                    ? "border-[#C85A32] bg-[#FDF2ED] shadow-sm"
                    : "border-[#E4DDD0] bg-[#FBF9F4] hover:border-[#C8BFB0]"
                }`}
              >
                <p className="text-sm font-bold text-[#171A18]">{opt.title}</p>
                <p className="mt-0.5 text-[11px] text-[#6B7069]">{opt.desc}</p>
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
              onError={setError}
            />
          </div>

          {passwordAllowed ? (
            <>
              <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[#8C9089]">
                <div className="h-px flex-1 bg-[#E4DDD0]" />
                <span>or register with email</span>
                <div className="h-px flex-1 bg-[#E4DDD0]" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#525852]">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full rounded-xl border border-[#DDD5C7] bg-[#FBF9F4] px-4 py-2.5 text-sm outline-none focus:border-[#C85A32] focus:bg-white"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#525852]">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full rounded-xl border border-[#DDD5C7] bg-[#FBF9F4] px-4 py-2.5 text-sm outline-none focus:border-[#C85A32] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#525852]">
                      Phone
                    </label>
                    <input
                      type="tel"
                      required
                      pattern="^\+?[0-9]{10,15}$"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full rounded-xl border border-[#DDD5C7] bg-[#FBF9F4] px-4 py-2.5 text-sm outline-none focus:border-[#C85A32] focus:bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#525852]">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars, upper, lower & digit"
                    className="w-full rounded-xl border border-[#DDD5C7] bg-[#FBF9F4] px-4 py-2.5 text-sm outline-none focus:border-[#C85A32] focus:bg-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#C85A32] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#AE4A26] disabled:opacity-60"
                >
                  {submitting
                    ? "Creating account..."
                    : `Register as ${role === "owner" ? "PG Owner" : "Student"}`}
                </button>
              </form>
            </>
          ) : (
            <p className="mt-4 rounded-xl border border-[#E4DDD0] bg-[#FBF9F4] p-3.5 text-center text-xs text-[#525852]">
              Only verified Google sign-ups are permitted by platform policy.
            </p>
          )}

          <p className="mt-5 text-center text-sm text-[#6B7069]">
            Already registered?{" "}
            <Link to="/login" className="font-semibold text-[#C85A32] hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}
