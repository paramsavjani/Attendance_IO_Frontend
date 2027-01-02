import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, HashRouter, Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Analytics as VercelAnalytics } from "@vercel/analytics/react";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { AttendanceProvider, useAttendance } from "@/contexts/AttendanceContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AndroidWebViewBlock } from "@/components/AndroidWebViewBlock";
import { UpdateDialog } from "@/components/UpdateDialog";
import { NotificationPermissionGate } from "@/components/NotificationPermissionGate";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Timetable from "./pages/Timetable";
import LabTutorial from "./pages/LabTutorial";
import Profile from "./pages/Profile";
import AppAnalyticsPage from "./pages/AppAnalyticsPage";
import Search from "./pages/Search";
import Analytics from "./pages/Analytics";
import MyFeedback from "./pages/MyFeedback";
import Placements from "./pages/Placements";
import PlacementExperiences from "./pages/PlacementExperiences";
import ShareExperience from "./pages/ShareExperience";
import SubjectAnalysisDetail from "./pages/SubjectAnalysisDetail";
import Courses from "./pages/Courses";
import SubjectOnboarding from "./pages/SubjectOnboarding";
import Intro from "./pages/Intro";
import NotFound from "./pages/NotFound";
import BackendUpdating from "./pages/BackendUpdating";
import NoInternet from "./pages/NoInternet";
import { OfflineStatusPill } from "@/components/offline/OfflineStatusPill";
import { hasOfflineSnapshot } from "@/lib/offlineCache";
import { hasToken } from "@/lib/token";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import DeleteAccount from "./pages/DeleteAccount";
import ErrorOldVersion from "./pages/ErrorOldVersion";
import Assistant from "./pages/Assistant";
import AssistantGuide from "./pages/AssistantGuide";
import Planner from "./pages/Planner";
import { ServerPopup } from "@/components/ServerPopup";
import { OtaUpdatePopup } from "@/components/OtaUpdatePopup";
import { FeedbackReplyDialog } from "@/components/FeedbackReplyDialog";
import { NewContributorWelcome } from "@/components/contributors/NewContributorWelcome";
import { Capacitor } from "@capacitor/core";
import { useEffect, useRef, useState } from "react";
import { API_CONFIG, checkAppUpdate, type AppUpdateResponse } from "@/lib/api";

const queryClient = new QueryClient();

const NON_CRITICAL_UPDATE_SHOWN_DATE_KEY = "attendance_io_non_critical_update_shown_date";

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10); // "YYYY-MM-DD"
}

function shouldShowNonCriticalUpdateToday(): boolean {
  try {
    const lastShown = localStorage.getItem(NON_CRITICAL_UPDATE_SHOWN_DATE_KEY);
    const today = getTodayDateString();
    return lastShown !== today;
  } catch {
    return true;
  }
}

function markNonCriticalUpdateShownToday(): void {
  try {
    localStorage.setItem(NON_CRITICAL_UPDATE_SHOWN_DATE_KEY, getTodayDateString());
  } catch {
    // ignore
  }
}

/**
 * Component to handle app update checks on launch.
 * Critical updates: shown every time.
 * Non-critical updates: shown only on the first app open of each day.
 */
function AppUpdateChecker() {
  const [updateInfo, setUpdateInfo] = useState<AppUpdateResponse | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    // Check for updates on app launch
    const checkUpdate = async () => {
      try {
        const result = await checkAppUpdate();
        if (!result || !result.isUpdateRequired) return;

        // Critical update: always show
        if (result.isCritical) {
          setUpdateInfo(result);
          setIsOpen(true);
          return;
        }

        // Non-critical: show only on first open of the day
        if (shouldShowNonCriticalUpdateToday()) {
          markNonCriticalUpdateShownToday();
          setUpdateInfo(result);
          setIsOpen(true);
        }
      } catch (error) {
        console.error("Failed to check app update:", error);
      }
    };

    // Small delay to ensure app is fully loaded
    const timer = setTimeout(() => {
      checkUpdate();
    }, 500);

    return () => clearTimeout(timer);
  }, []);

  const handleDismiss = () => {
    if (updateInfo && !updateInfo.isCritical) {
      markNonCriticalUpdateShownToday();
      setIsOpen(false);
    }
  };

  if (!updateInfo) {
    return null;
  }

  return (
    <UpdateDialog
      open={isOpen}
      isCritical={updateInfo.isCritical}
      title={updateInfo.title}
      message={updateInfo.message}
      onDismiss={handleDismiss}
    />
  );
}

import { MainLayout } from "@/components/layout/MainLayout";

let launchLinkHandled = false;

const SHORTCUT_PAGES: Record<string, string> = {
  assistant: "/assistant",
  search: "/search",
  profile: "/profile",
};

/**
 * App-icon shortcuts and widgets open com.attendanceio.app://open?page=assistant|search|profile
 * (the Ask AI widget adds &q=<question>). Older links
 * like ?polls=open still open on the home page.
 */
function ShortcutLinks() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const go = (url?: string) => {
      if (!url?.startsWith("com.attendanceio.app://open")) return;
      const query = url.split("?")[1] ?? "";
      const params = new URLSearchParams(query);
      const page = params.get("page");
      // The Ask AI widget's chips carry their question (?page=assistant&q=...)
      const question = params.get("q");
      if (page && SHORTCUT_PAGES[page]) navigate(SHORTCUT_PAGES[page] + (question ? `?q=${encodeURIComponent(question)}` : ""));
      else navigate(`/dashboard${query ? `?${query}` : ""}`);
    };
    let handle: { remove: () => Promise<void> } | undefined;
    let cancelled = false;
    import("@capacitor/app").then(async ({ App }) => {
      if (!launchLinkHandled) {
        launchLinkHandled = true;
        go((await App.getLaunchUrl())?.url);
      }
      const h = await App.addListener("appUrlOpen", ({ url }) => go(url));
      if (cancelled) h.remove();
      else handle = h;
    });
    // A tapped push notification can carry a page to open (data.route, e.g. "/placements").
    // The plugin holds a tap that launched the app until this listener is added.
    let tapHandle: { remove: () => Promise<void> } | undefined;
    import("@capacitor/push-notifications").then(async ({ PushNotifications }) => {
      const h = await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
        const route = (notification.data as { route?: string } | undefined)?.route;
        if (route && /^\/[a-z0-9/_-]*$/i.test(route)) navigate(route, { state: { from: "notification" } });
      });
      if (cancelled) h.remove();
      else tapHandle = h;
    });
    return () => {
      cancelled = true;
      handle?.remove();
      tapHandle?.remove();
    };
  }, [navigate]);
  return null;
}

function AppRoutes() {
  const { isAuthenticated, isLoadingAuth, checkAuth } = useAuth();
  const { hasCompletedOnboarding, hasSeenIntro, isLoadingEnrolledSubjects } = useAttendance();
  const location = useLocation();
  const isNativeApp = Capacitor.isNativePlatform();
  const [isOfflineOnNative, setIsOfflineOnNative] = useState(
    isNativeApp && typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [isBackendAvailableOnNative, setIsBackendAvailableOnNative] = useState<boolean | null>(
    isNativeApp ? null : true
  );
  // Track previous backend state so we know when it transitions to available
  const prevBackendAvailableRef = useRef<boolean | null>(isNativeApp ? null : true);
  // With a saved copy of this account's data the app draws straight away; the health check and
  // login refresh run behind it instead of holding a "Loading..." screen for a network round trip.
  const hasShownAppRef = useRef(isNativeApp && hasToken() && hasOfflineSnapshot());

  // Don't show popups/announcements on error page
  const isErrorPage = location.pathname === "/error-old-version";

  // Track online/offline state
  useEffect(() => {
    if (!isNativeApp) return;

    const updateNetworkState = () => {
      setIsOfflineOnNative(!navigator.onLine);
    };

    updateNetworkState();
    window.addEventListener("online", updateNetworkState);
    window.addEventListener("offline", updateNetworkState);

    return () => {
      window.removeEventListener("online", updateNetworkState);
      window.removeEventListener("offline", updateNetworkState);
    };
  }, [isNativeApp]);

  // When internet is available, check backend health with retries.
  // Retries prevent false "Backend Updating" flashes right after the network
  // comes back (the OS fires "online" before the route is actually usable).
  useEffect(() => {
    if (!isNativeApp) return;

    if (isOfflineOnNative) {
      setIsBackendAvailableOnNative(null);
      return;
    }

    let isCancelled = false;
    const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));
    // Delays before retry 1, 2, 3 (ms)
    const retryDelays = [1500, 3000, 5000];

    const checkWithRetries = async () => {
      setIsBackendAvailableOnNative(null);

      for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
        if (isCancelled) return;

        // Wait before every attempt except the first
        if (attempt > 0) {
          await sleep(retryDelays[attempt - 1]);
          if (isCancelled) return;
        }

        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 5000);
          const response = await fetch(`${API_CONFIG.BASE_URL}/actuator/health`, {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
          });
          clearTimeout(timeoutId);

          if (!isCancelled && response.ok) {
            setIsBackendAvailableOnNative(true);
            return;
          }
        } catch {
          // swallow and retry
        }
      }

      if (!isCancelled) {
        setIsBackendAvailableOnNative(false);
      }
    };

    checkWithRetries();

    return () => {
      isCancelled = true;
    };
  }, [isNativeApp, isOfflineOnNative]);

  // While "Backend Updating" is visible, keep polling every 15 s.
  // When the backend comes back the screen disappears automatically — no manual refresh needed.
  useEffect(() => {
    if (!isNativeApp || isBackendAvailableOnNative !== false) return;

    let isCancelled = false;

    const poll = async () => {
      if (isCancelled) return;
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(`${API_CONFIG.BASE_URL}/actuator/health`, {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (!isCancelled && response.ok) {
          setIsBackendAvailableOnNative(true);
        }
      } catch {
        // still down, keep waiting
      }
    };

    const intervalId = setInterval(poll, 15_000);
    return () => {
      isCancelled = true;
      clearInterval(intervalId);
    };
  }, [isNativeApp, isBackendAvailableOnNative]);

  // When backend transitions from unavailable/loading → available, re-run auth
  // so a user with a valid token lands on the dashboard, not the login page.
  useEffect(() => {
    if (
      isNativeApp &&
      isBackendAvailableOnNative === true &&
      prevBackendAvailableRef.current !== true
    ) {
      checkAuth();
    }
    prevBackendAvailableRef.current = isBackendAvailableOnNative;
  }, [isNativeApp, isBackendAvailableOnNative, checkAuth]);

  // Offline with a saved copy of this account's data: open on that instead of the error page
  const canOpenOffline = isOfflineOnNative && hasToken() && hasOfflineSnapshot();

  if (isOfflineOnNative && !canOpenOffline) {
    return <NoInternet />;
  }

  // Block on the health check only before the app has been shown; once it's open, a reconnect
  // shouldn't flash a loading screen over what the student is doing.
  if (isNativeApp && isBackendAvailableOnNative === null && !isOfflineOnNative && !hasShownAppRef.current) {
    return (
      <div className="min-h-screen flex items-center justify-center safe-area-top" style={{ backgroundColor: '#000', color: '#fff' }}>
        <div>Loading...</div>
      </div>
    );
  }

  if (isNativeApp && isBackendAvailableOnNative === false && !isOfflineOnNative) {
    return <BackendUpdating />;
  }

  // Show loading while checking authentication status
  if (isLoadingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center safe-area-top" style={{ backgroundColor: '#000', color: '#fff' }}>
        <div>Loading...</div>
      </div>
    );
  }

  // Wait for enrolled subjects to load before making routing decisions
  // Only show loading if authenticated (unauthenticated users should see login)
  if (isAuthenticated && isLoadingEnrolledSubjects) {
    return (
      <div className="min-h-screen flex items-center justify-center safe-area-top" style={{ backgroundColor: '#000', color: '#fff' }}>
        <div>Loading...</div>
      </div>
    );
  }

  hasShownAppRef.current = true;

  return (
    <>
      {!isErrorPage && isAuthenticated && <OfflineStatusPill />}
      {!isErrorPage && <AndroidWebViewBlock />}
      {!isErrorPage && <AppUpdateChecker />}
      {!isErrorPage && <OtaUpdatePopup />}
      {!isErrorPage && isAuthenticated && <ServerPopup />}
      {!isErrorPage && isAuthenticated && <FeedbackReplyDialog />}
      {!isErrorPage && isAuthenticated && <NewContributorWelcome />}
      {!isErrorPage && isAuthenticated && <ShortcutLinks />}
      <Routes>
        <Route
          path="/"
          element={
            isAuthenticated
              ? hasCompletedOnboarding
                ? <Navigate to="/dashboard" replace />
                : hasSeenIntro
                  ? <Navigate to="/onboarding" replace />
                  : <Navigate to="/intro" replace />
              : <Navigate to="/login" replace />
          }
        />
        <Route path="/login" element={<Login />} />
        <Route path="/error-old-version" element={<ErrorOldVersion />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/delete-account" element={<DeleteAccount />} />
        <Route
          path="/intro"
          element={
            <ProtectedRoute>
              {hasCompletedOnboarding ? <Navigate to="/dashboard" replace /> : <Intro />}
            </ProtectedRoute>
          }
        />
        <Route
          path="/onboarding"
          element={
            <ProtectedRoute>
              {hasCompletedOnboarding
                ? <Navigate to="/dashboard" replace />
                : !hasSeenIntro
                  ? <Navigate to="/intro" replace />
                  : <SubjectOnboarding />}
            </ProtectedRoute>
          }
        />

        {/* Assistant is full-screen: no bottom nav, its own fixed header */}
        <Route
          path="/assistant"
          element={
            <ProtectedRoute>
              <Assistant />
            </ProtectedRoute>
          }
        />

        <Route
          path="/assistant/guide"
          element={
            <ProtectedRoute>
              <AssistantGuide />
            </ProtectedRoute>
          }
        />

        {/* Protected Routes with Persistent MainLayout */}
        <Route element={<MainLayout />}>
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                {hasCompletedOnboarding ? <Dashboard /> : <Navigate to="/onboarding" replace />}
              </ProtectedRoute>
            }
          />
          <Route
            path="/timetable"
            element={
              <ProtectedRoute>
                <Timetable />
              </ProtectedRoute>
            }
          />
          <Route
            path="/planner"
            element={
              <ProtectedRoute>
                <Planner />
              </ProtectedRoute>
            }
          />
          <Route
            path="/lab-tutorial"
            element={
              <ProtectedRoute>
                {hasCompletedOnboarding ? <LabTutorial /> : <Navigate to="/onboarding" replace />}
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app-analytics"
            element={
              <ProtectedRoute>
                <AppAnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/search"
            element={
              <ProtectedRoute>
                <Search />
              </ProtectedRoute>
            }
          />
          <Route
            path="/analytics"
            element={
              <ProtectedRoute>
                <Analytics />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-feedback"
            element={
              <ProtectedRoute>
                <MyFeedback />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-feedback/:id"
            element={
              <ProtectedRoute>
                <MyFeedback />
              </ProtectedRoute>
            }
          />
          <Route
            path="/placements"
            element={
              <ProtectedRoute>
                <Placements />
              </ProtectedRoute>
            }
          />
          <Route
            path="/placements/experiences"
            element={
              <ProtectedRoute>
                <PlacementExperiences />
              </ProtectedRoute>
            }
          />
          <Route
            path="/placements/experiences/share"
            element={
              <ProtectedRoute>
                <ShareExperience />
              </ProtectedRoute>
            }
          />
          <Route
            path="/placements/experiences/:expId"
            element={
              <ProtectedRoute>
                <PlacementExperiences />
              </ProtectedRoute>
            }
          />
          <Route
            path="/placements/:id"
            element={
              <ProtectedRoute>
                <Placements />
              </ProtectedRoute>
            }
          />
          <Route
            path="/courses"
            element={
              <ProtectedRoute>
                <Courses />
              </ProtectedRoute>
            }
          />
          <Route
            path="/courses/:code"
            element={
              <ProtectedRoute>
                <Courses />
              </ProtectedRoute>
            }
          />
          <Route
            path="/subject-analysis/:subjectCode"
            element={
              <ProtectedRoute>
                <SubjectAnalysisDetail />
              </ProtectedRoute>
            }
          />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <AttendanceProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <NotificationPermissionGate>
            {Capacitor.isNativePlatform() ? (
              <HashRouter>
                <AppRoutes />
              </HashRouter>
            ) : (
              <BrowserRouter>
                <AppRoutes />
              </BrowserRouter>
            )}
            {!Capacitor.isNativePlatform() && <VercelAnalytics />}
          </NotificationPermissionGate>
        </TooltipProvider>
      </AttendanceProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
