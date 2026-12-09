import { Suspense, useState } from "react";
import { ChunkRecoveryBootstrap } from "@app/components/ChunkRecoveryBootstrap";
import { AuthProvider } from "@app/providers/AuthContext";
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
import { ErrorBoundary } from "@shared/components/ErrorBoundary";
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
import { dashboardLayoutChunk, lazyRoute, loginChunk, notFoundChunk, pageChunks } from "@app/routeChunks";

// The page imports live in routeChunks so boot and sidebar-hover preloading start the
// very same downloads these lazy components wait on.
const Login = lazyRoute(loginChunk);
const DashboardLayout = lazyRoute(dashboardLayoutChunk);

const Dashboard = lazyRoute(pageChunks["/"]);
const Employees = lazyRoute(pageChunks["/employees"]);
const Attendance = lazyRoute(pageChunks["/attendance"]);
const Orders = lazyRoute(pageChunks["/orders"]);
const Salaries = lazyRoute(pageChunks["/salaries"]);
const Advances = lazyRoute(pageChunks["/advances"]);
const Leaves = lazyRoute(pageChunks["/leaves"]);
const Letters = lazyRoute(pageChunks["/letters"]);
const FuelPage = lazyRoute(pageChunks["/fuel"]);
const MaintenancePage = lazyRoute(pageChunks["/maintenance"]);
const VehicleReportPage = lazyRoute(pageChunks["/maintenance/vehicle-report"]);
const Apps = lazyRoute(pageChunks["/apps"]);
const AppSettingsPage = lazyRoute(pageChunks["/apps/settings"]);
const Alerts = lazyRoute(pageChunks["/alerts"]);
const SettingsHub = lazyRoute(pageChunks["/settings"]);
const TelegramPage = lazyRoute(pageChunks["/telegram"]);
const ViolationResolverPage = lazyRoute(pageChunks["/violation-resolver"]);
const Motorcycles = lazyRoute(pageChunks["/motorcycles"]);
const VehicleAssignment = lazyRoute(pageChunks["/vehicle-assignment"]);
const EmployeeTiers = lazyRoute(pageChunks["/employee-tiers"]);
const ProfilePage = lazyRoute(pageChunks["/profile"]);
const NotFound = lazyRoute(notFoundChunk);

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
        {/* Inside LanguageProvider so the locale follows the language switcher, and
            inside the router so link components can use client-side navigation. */}
          <ReactAriaRootProvider>
            <TemporalProvider>
              <SystemSettingsProvider>
                <Outlet />
              </SystemSettingsProvider>
            </TemporalProvider>
          </ReactAriaRootProvider>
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
          { path: "letters", element: <PageGuard pageKey="letters"><Letters /></PageGuard> },
          { path: "orders", element: <TabPageGuard page="orders"><Orders /></TabPageGuard> },
          { path: "salaries", element: <PageGuard pageKey="salaries"><Salaries /></PageGuard> },
          { path: "salary-schemes", element: <Navigate to="/settings?tab=schemes" replace /> },
          { path: "advances", element: <PageGuard pageKey="advances"><Advances /></PageGuard> },
          { path: "finance", element: <Navigate to="/" replace /> },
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
          { path: "telegram", element: <PageGuard pageKey="settings"><TelegramPage /></PageGuard> },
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
