import { lazy, Suspense, useState } from "react";
import { ChunkRecoveryBootstrap } from "@app/components/ChunkRecoveryBootstrap";
import { AuthProvider } from "@app/providers/AuthContext";
import { HeroUiRootProvider } from "@app/providers/HeroUiProvider";
import { LanguageProvider } from "@app/providers/LanguageContext";
import { ReactAriaRootProvider } from "@app/providers/ReactAriaProvider";
import { SystemSettingsProvider } from "@app/providers/SystemSettingsContext";
import { TemporalProvider } from "@app/providers/TemporalContext";
import { ThemeProvider } from "@app/providers/ThemeContext";
import PublicLayout from "@app/layout/PublicLayout";
import "@app/i18n";
import { ErrorContextSync } from "@app/components/ErrorContextSync";
import { ProgressBar } from "@shared/components/ProgressBar";
import { KeyboardShortcuts } from "@shared/components/KeyboardShortcuts";
import { OfflineIndicator } from "@shared/components/OfflineIndicator";
import { TooltipProvider } from "@shared/components/ui/tooltip";
import { Toaster } from "@shared/components/ui/sonner";
import ErrorBoundary from "@shared/components/ErrorBoundary";
import Loading from "@shared/components/Loading";
import PageGuard from "@shared/components/PageGuard";
import ProtectedRoute from "@shared/components/ProtectedRoute";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Navigate, RouterProvider, createBrowserRouter, Outlet, useLocation } from "react-router-dom";
import { emitAuthFailure, isStrictUnauthenticatedError } from "@shared/lib/auth/authFailureBus";
import { UndoProvider } from "@shared/context/UndoContext";
import { GlobalDataTableSorting } from "@shared/components/table/GlobalDataTableSorting";
import { GlobalTableKeyboardNavigation } from "@shared/components/table/GlobalTableKeyboardNavigation";
import { defaultQueryRetry } from "@shared/lib/query";
import { guardedTabPermission } from "@app/routeTabPermissions";

const Login = lazy(() => import("@modules/auth/pages/LoginPage"));
const DashboardLayout = lazy(() => import("@app/layout/DashboardLayout"));

const Dashboard = lazy(() => import("@modules/dashboard/pages/DashboardPage"));
const Employees = lazy(() => import("@modules/employees/pages/EmployeesPage"));
const Attendance = lazy(() => import("@modules/attendance/pages/AttendancePage"));
const Orders = lazy(() => import("@modules/orders/pages/OrdersPage"));
const Salaries = lazy(() => import("@modules/salaries/pages/SalariesPage"));
const Advances = lazy(() => import("@modules/advances/pages/AdvancesPage"));
const Leaves = lazy(() => import("@modules/leaves/pages/LeavesPage"));
const FuelPage = lazy(() => import("@modules/fuel/pages/FuelPage"));
const MaintenancePage = lazy(() => import("@modules/maintenance/pages/MaintenancePage"));
const VehicleReportPage = lazy(() => import("@modules/maintenance/pages/VehicleReportPage"));
const Apps = lazy(() => import("@modules/apps/pages/AppsPage"));
const AppSettingsPage = lazy(() => import("@modules/apps/pages/AppSettingsPage").then(m => ({ default: m.AppSettingsPage })));
const Alerts = lazy(() => import("@modules/alerts/pages/AlertsPage"));
const SettingsHub = lazy(() => import("@modules/settings/pages/SettingsHubPage"));
const ViolationResolverPage = lazy(() => import("@modules/violations/pages/ViolationResolverPage"));
const FinancePage = lazy(() => import("@modules/finance/pages/FinancePage"));
const Motorcycles = lazy(() => import("@modules/vehicles/pages/MotorcyclesPage"));
const VehicleAssignment = lazy(() => import("@modules/vehicles/pages/VehicleAssignmentPage"));
const EmployeeTiers = lazy(() => import("@modules/employees/pages/EmployeeTiersPage"));
const ProfilePage = lazy(() => import("@modules/auth/pages/ProfilePage"));
const NotFound = lazy(() => import("@app/pages/NotFound"));

const PageLoader = () => {
  const location = useLocation();
  const resetKey = `${location.pathname}${location.search}`;
  return <Loading minHeightClassName="min-h-[300px]" resetKey={resetKey} />;
};

const handleGlobalAuthError = (source: "query" | "mutation", error: unknown) => {
  if (!isStrictUnauthenticatedError(error)) return;
  emitAuthFailure({ source, reason: "unauthenticated" });
};

function createQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => handleGlobalAuthError("query", error),
    }),
    mutationCache: new MutationCache({
      onError: (error) => handleGlobalAuthError("mutation", error),
    }),
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000,
        gcTime: 30 * 60 * 1000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: defaultQueryRetry,
      },
    },
  });
}

const TabPageGuard = ({ page, children }: { page: 'orders' | 'settings'; children: React.ReactNode }) => {
  const { search } = useLocation();
  return <PageGuard pageKey={guardedTabPermission(page, search)}>{children}</PageGuard>;
};

const DashboardRouteShell = () => (
  <Suspense fallback={<PageLoader />}>
    <DashboardLayout>
      <ErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
      </ErrorBoundary>
    </DashboardLayout>
  </Suspense>
);

const AppProvidersShell = () => (
  <AuthProvider>
    <UndoProvider>
      <ErrorContextSync />
      <ProgressBar />
      <KeyboardShortcuts />
      <OfflineIndicator />
      <LanguageProvider>
        {/* Inside LanguageProvider so HeroUI's locale follows the language
            switcher, and inside the router so it can use client-side navigation.
            ReactAriaRootProvider is the React Aria Components equivalent, nested
            here while the migration off HeroUI (shared/components/ui/) is in
            progress — see the migration plan. HeroUiRootProvider is removed once
            every adapter has moved over, leaving this as the sole UI provider. */}
        <HeroUiRootProvider>
          <ReactAriaRootProvider>
            <TemporalProvider>
              <SystemSettingsProvider>
                <Outlet />
              </SystemSettingsProvider>
            </TemporalProvider>
          </ReactAriaRootProvider>
        </HeroUiRootProvider>
      </LanguageProvider>
    </UndoProvider>
  </AuthProvider>
);

const router = createBrowserRouter([
  {
    path: "/",
    element: <AppProvidersShell />,
    children: [
      {
        path: "login",
        element: (
          <PublicLayout>
            <Login />
          </PublicLayout>
        ),
      },
      {
        path: "/",
        element: (
          <ProtectedRoute>
            <DashboardRouteShell />
          </ProtectedRoute>
        ),
        children: [
          { index: true, element: <PageGuard pageKey="dashboard"><Dashboard /></PageGuard> },
          { path: "employees", element: <PageGuard pageKey="employees"><Employees /></PageGuard> },
          { path: "attendance", element: <PageGuard pageKey="attendance"><Attendance /></PageGuard> },
          { path: "leaves", element: <PageGuard pageKey="leaves"><Leaves /></PageGuard> },
          { path: "orders", element: <TabPageGuard page="orders"><Orders /></TabPageGuard> },
          { path: "salaries", element: <PageGuard pageKey="salaries"><Salaries /></PageGuard> },
          { path: "salary-schemes", element: <Navigate to="/settings?tab=schemes" replace /> },
          { path: "advances", element: <PageGuard pageKey="advances"><Advances /></PageGuard> },
          { path: "finance", element: <PageGuard pageKey="finance"><FinancePage /></PageGuard> },
          { path: "wallet", element: <Navigate to="/orders?tab=wallet" replace /> },
          { path: "motorcycles", element: <PageGuard pageKey="vehicles"><Motorcycles /></PageGuard> },
          {
            path: "vehicle-assignment",
            element: <PageGuard pageKey="vehicle_assignment"><VehicleAssignment /></PageGuard>,
          },
          { path: "fuel", element: <PageGuard pageKey="fuel"><FuelPage /></PageGuard> },
          { path: "maintenance", element: <PageGuard pageKey="maintenance"><MaintenancePage /></PageGuard> },
          { path: "maintenance/vehicle-report", element: <PageGuard pageKey="vehicle_report"><VehicleReportPage /></PageGuard> },
          { path: "apps", element: <PageGuard pageKey="apps"><Apps /></PageGuard> },
          { path: "apps/settings", element: <PageGuard pageKey="app_settings"><AppSettingsPage /></PageGuard> },
          { path: "alerts", element: <PageGuard pageKey="alerts"><Alerts /></PageGuard> },
          { path: "employee-tiers", element: <PageGuard pageKey="employee_tiers"><EmployeeTiers /></PageGuard> },
          { path: "profile", element: <ProfilePage /> },
          { path: "profile-page", element: <Navigate to="/profile" replace /> },
          { path: "settings", element: <TabPageGuard page="settings"><SettingsHub /></TabPageGuard> },
          { path: "settings/general", element: <Navigate to="/settings?tab=general" replace /> },
          { path: "settings/schemes", element: <Navigate to="/salary-schemes" replace /> },
          { path: "settings/users", element: <Navigate to="/settings?tab=users" replace /> },
          { path: "settings/permissions", element: <Navigate to="/settings?tab=users" replace /> },
          { path: "settings/profile", element: <Navigate to="/profile" replace /> },
          { path: "activity-log", element: <Navigate to="/settings?tab=activity" replace /> },
          { path: "reports", element: <Navigate to="/settings?tab=activity" replace /> },
          { path: "vehicles", element: <Navigate to="/motorcycles" replace /> },
          { path: "vehicle-tracking", element: <Navigate to="/motorcycles" replace /> },
          { path: "deductions", element: <Navigate to="/advances" replace /> },
          {
            path: "violation-resolver",
            element: <PageGuard pageKey="violation_resolver"><ViolationResolverPage /></PageGuard>,
          },
          { path: "*", element: <NotFound /> },
        ],
      },
    ],
  },
]);

const App = () => {
  const [queryClient] = useState(createQueryClient);

  return (
  <QueryClientProvider client={queryClient}>
    <ChunkRecoveryBootstrap />
    <ThemeProvider>
      <TooltipProvider>
        <Toaster />
        <GlobalDataTableSorting />
        <GlobalTableKeyboardNavigation />
        <ErrorBoundary>
          <RouterProvider router={router} />
        </ErrorBoundary>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
  );
};

export default App;
