import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Navigate } from "react-router-dom";

import {
  apiRequest,
  clearAuthTokens,
  hasStoredToken,
  registerUnauthorizedHandler,
  setAuthTokens,
} from "./api";
import type {
  AuthConfigResponse,
  AuthTokenResponse,
  GoogleAuthResponse,
  UserProfile,
  UserRole,
} from "./types";

interface AuthContextValue {
  user: UserProfile | null;
  authConfig: AuthConfigResponse | null;
  authConfigError: string | null;
  reloadAuthConfig: () => void;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  loginWithGoogle: (payload: {
    id_token: string;
    role?: UserRole;
    phone?: string;
    date_of_birth?: string;
    parent_email?: string;
  }) => Promise<GoogleAuthResponse>;
  register: (payload: {
    full_name: string;
    email: string;
    phone: string;
    password: string;
    role: UserRole;
    date_of_birth: string;
    parent_email?: string;
  }) => Promise<AuthTokenResponse>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfigResponse | null>(null);
  const [authConfigError, setAuthConfigError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(hasStoredToken());

  const logout = useCallback(() => {
    if (hasStoredToken()) {
      void apiRequest("/api/auth/logout", { method: "POST" }).catch(() => {});
    }
    clearAuthTokens();
    setUser(null);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(logout);
  }, [logout]);

  const reloadAuthConfig = useCallback(() => {
    setAuthConfigError(null);
    apiRequest<AuthConfigResponse>("/api/auth/config", { skipAuth: true })
      .then((cfg) => {
        setAuthConfig(cfg);
        setAuthConfigError(null);
      })
      .catch(() => {
        setAuthConfigError(
          "Cannot reach backend /api/auth/config. Start or restart uvicorn on port 8000."
        );
      });
  }, []);

  useEffect(() => {
    reloadAuthConfig();
  }, [reloadAuthConfig]);

  useEffect(() => {
    if (!hasStoredToken()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    apiRequest<UserProfile>("/api/auth/me")
      .then((profile) => {
        if (!cancelled) {
          setUser(profile);
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearAuthTokens();
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<UserProfile> => {
    const res = await apiRequest<AuthTokenResponse>("/api/auth/login", {
      method: "POST",
      body: { email, password },
      skipAuth: true,
    });
    if (res.access_token && res.refresh_token) {
      setAuthTokens(res.access_token, res.refresh_token);
    }
    setUser(res.user);
    return res.user;
  }, []);

  const loginWithGoogle = useCallback(
    async (payload: {
      id_token: string;
      role?: UserRole;
      phone?: string;
      date_of_birth?: string;
      parent_email?: string;
    }): Promise<GoogleAuthResponse> => {
      const res = await apiRequest<GoogleAuthResponse>("/api/auth/google", {
        method: "POST",
        body: payload,
        skipAuth: true,
      });
      if (
        !res.requires_onboarding &&
        !res.requires_parent_consent &&
        res.access_token &&
        res.refresh_token &&
        res.user
      ) {
        setAuthTokens(res.access_token, res.refresh_token);
        setUser(res.user);
      }
      return res;
    },
    []
  );

  const register = useCallback(
    async (payload: {
      full_name: string;
      email: string;
      phone: string;
      password: string;
      role: UserRole;
      date_of_birth: string;
      parent_email?: string;
    }): Promise<AuthTokenResponse> => {
      const res = await apiRequest<AuthTokenResponse>("/api/auth/register", {
        method: "POST",
        body: payload,
        skipAuth: true,
      });
      if (!res.requires_parent_consent && res.access_token && res.refresh_token) {
        setAuthTokens(res.access_token, res.refresh_token);
        setUser(res.user);
      }
      return res;
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        authConfig,
        authConfigError,
        reloadAuthConfig,
        loading,
        login,
        loginWithGoogle,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

export function ProtectedRoute({
  allowedRole,
  children,
}: {
  allowedRole: UserRole;
  children: ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090A0E]">
        <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] px-6 py-4 text-sm font-medium text-[#8A909E]">
          Verifying session...
        </div>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== allowedRole) {
    if (user.role === "admin" && user.is_admin) {
      return <Navigate to="/admin" replace />;
    }
    return <Navigate to={user.role === "owner" ? "/owner" : "/student"} replace />;
  }
  return <>{children}</>;
}

export function AdminRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090A0E]">
        <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] px-6 py-4 text-sm font-medium text-[#8A909E]">
          Verifying admin privileges...
        </div>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (!user.is_admin) {
    return <Navigate to={user.role === "owner" ? "/owner" : "/student"} replace />;
  }
  return <>{children}</>;
}
