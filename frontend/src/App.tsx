import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AdminDashboardPage } from "./admin/AdminDashboardPage";
import { LoginPage, RegisterPage } from "./auth/AuthPages";
import { ParentConsentPage } from "./auth/ParentConsentPage";
import { AICopilotPage } from "./owner/AICopilotPage";
import { AlertsPage } from "./owner/AlertsPage";
import { ComplaintsPage } from "./owner/ComplaintsPage";
import { InventoryPage } from "./owner/InventoryPage";
import { OverviewPage } from "./owner/OverviewPage";
import { OwnerLayout } from "./owner/OwnerLayout";
import { PaymentsPage } from "./owner/PaymentsPage";
import { ReportsPage } from "./owner/ReportsPage";
import { TenanciesPage } from "./owner/TenanciesPage";
import { AdminRoute, AuthProvider, ProtectedRoute, useAuth } from "./shared/auth";
import { StayDashboardPage } from "./student/StayDashboardPage";
import { FindPGPage } from "./student/FindPGPage";
import { StudentComplaintsPage } from "./student/StudentComplaintsPage";
import { StudentLayout } from "./student/StudentLayout";
import { StudentPaymentsPage } from "./student/StudentPaymentsPage";

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.is_admin) return <Navigate to="/admin" replace />;
  return <Navigate to={user.role === "owner" ? "/owner" : "/student"} replace />;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/parent-consent" element={<ParentConsentPage />} />
          <Route
            path="/owner-preview"
            element={
              <OwnerLayout>
                <OverviewPage />
              </OwnerLayout>
            }
          />
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <AdminDashboardPage />
              </AdminRoute>
            }
          />

          {/* Owner Command Routes */}
          <Route
            path="/owner"
            element={
              <ProtectedRoute allowedRole="owner">
                <OwnerLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<OverviewPage />} />
            <Route path="inventory" element={<InventoryPage />} />
            <Route path="tenancies" element={<TenanciesPage />} />
            <Route path="payments" element={<PaymentsPage />} />
            <Route path="complaints" element={<ComplaintsPage />} />
            <Route path="ai" element={<AICopilotPage />} />
            <Route path="alerts" element={<AlertsPage />} />
            <Route path="reports" element={<ReportsPage />} />
          </Route>

          {/* Student Living Routes */}
          <Route
            path="/student"
            element={
              <ProtectedRoute allowedRole="student">
                <StudentLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<StayDashboardPage />} />
            <Route path="discover" element={<FindPGPage />} />
            <Route path="payments" element={<StudentPaymentsPage />} />
            <Route path="complaints" element={<StudentComplaintsPage />} />
          </Route>

          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;

