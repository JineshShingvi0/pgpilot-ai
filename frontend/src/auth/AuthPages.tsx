import { useState, type FormEvent } from "react";
import { Building2, KeyRound, ShieldCheck, Sparkles, UserCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { ApiError } from "../shared/api";
import { useAuth } from "../shared/auth";
import type { UserRole } from "../shared/types";
import { ToastBanner } from "../shared/ui";

function AuthShell({
  mode,
  children,
}: {
  mode: "login" | "register";
  children: React.ReactNode;
}) {
  return (
    <div className="architectural-grid min-h-screen bg-[#F6F3EC] px-4 py-8 sm:px-8">
      <div className="mx-auto grid max-w-6xl overflow-hidden rounded-3xl border border-[#DFD7C8] bg-[#FFFDF9] shadow-[0_24px_60px_-24px_rgba(23,26,24,0.18)] lg:grid-cols-12">
        {/* Left Architectural Editorial Brand Column */}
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
                  <p className="text-sm font-semibold">Bank-Grade Payment Verification</p>
                  <p className="text-xs text-[#A5B0AA]">
                    HMAC-verified Razorpay orders, digital receipts & zero key exposure
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="mt-8 text-[11px] uppercase tracking-[0.14em] text-[#839089]">
            {mode === "login" ? "Role-Isolated Access • JWT + RBAC" : "Instant Owner & Student Onboarding"}
          </p>
        </div>

        {/* Right Form Column */}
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
      <div className="mx-auto w-full max-w-md">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#C85A32]">
          <KeyRound className="h-3.5 w-3.5" />
          <span>Sign In</span>
        </div>
        <h2 className="mt-2 text-2xl font-bold text-[#171A18]">Welcome back to PGPilot</h2>
        <p className="mt-1 text-sm text-[#6B7069]">
          Your role automatically routes you to the Owner Command Console or Student Living Pass.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <ToastBanner message={error} onDismiss={() => setError(null)} />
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
    </AuthShell>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState<UserRole>("owner");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("+91");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

  return (
    <AuthShell mode="register">
      <div className="mx-auto w-full max-w-md">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#C85A32]">
          <UserCheck className="h-3.5 w-3.5" />
          <span>Create Account</span>
        </div>
        <h2 className="mt-2 text-2xl font-bold text-[#171A18]">Choose your workspace role</h2>

        {/* Distinct Tactile Role Selector */}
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

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <ToastBanner message={error} onDismiss={() => setError(null)} />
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
            {submitting ? "Creating account..." : `Register as ${role === "owner" ? "PG Owner" : "Student"}`}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-[#6B7069]">
          Already registered?{" "}
          <Link to="/login" className="font-semibold text-[#C85A32] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
