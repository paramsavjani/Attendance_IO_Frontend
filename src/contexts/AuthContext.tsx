import { createContext, useContext, useState, ReactNode, useEffect, useCallback, useRef } from "react";
import { readCachedJson } from "@/lib/offlineCache";
import { clearWidget } from "@/lib/widgetBridge";
import { API_CONFIG, authenticatedFetch, getAppBuildNumber } from "@/lib/api";
import { Capacitor } from "@capacitor/core";
import { clearUnreadUpdates } from "@/lib/placementUpdates";
import { initializePushNotifications, clearFcmToken } from "@/lib/notifications";
import { getToken, setToken, removeToken } from "@/lib/token";

interface Student {
  id: string;
  name: string;
  rollNumber?: string;
  semester?: number;
  email: string;
  pictureUrl?: string;
  /** True when the photo is one the student uploaded, not their Google one. */
  hasUploadedPicture?: boolean;
  sid?: string;
  phone?: string;
  isDemo?: boolean;
  /** Selected hours for daily reminder: 18 = 6 PM, 20 = 8 PM, 22 = 10 PM. Empty = off. */
  dailyReminderHours?: number[];
  afterLectureReminderEnabled?: boolean;
  /** Push when a classmate asks a poll in one of my subjects. */
  pollNotificationsEnabled?: boolean;
  /** Push for new placement updates: new companies, shortlists and results. */
  placementNotificationsEnabled?: boolean;
}

interface EnrolledSubject {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  lecturePlace: string | null;
  classroomLocation: string | null;
  color: string;
  minimumCriteria: number | null;
}

interface AuthContextType {
  student: Student | null;
  enrolledSubjects: EnrolledSubject[];
  isAuthenticated: boolean;
  isLoadingAuth: boolean;
  handleGoogleLogin: () => Promise<void>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Helper function to track app events - exported for use in other components
export async function trackAppEvent(eventType: string, metadata?: Record<string, unknown>) {
  const token = getToken();
  if (!token) return; // Only track if authenticated
  
  try {
    await authenticatedFetch(API_CONFIG.ENDPOINTS.TRACK_EVENT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        eventType,
        metadata,
      }),
    });
  } catch (error) {
    // Silently fail - don't interrupt app flow if tracking fails
    console.debug('Event tracking failed:', error);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toStudent(userData: any): Student {
  return {
    id: userData.id,
    name: userData.isDemo ? "Demo User" : userData.name,
    email: userData.email,
    rollNumber: userData.sid,
    pictureUrl: userData.pictureUrl,
    hasUploadedPicture: userData.hasUploadedPicture === true,
    sid: userData.sid,
    phone: userData.phone,
    isDemo: userData.isDemo || false,
    dailyReminderHours: Array.isArray(userData.dailyReminderHours) ? userData.dailyReminderHours : [],
    afterLectureReminderEnabled: userData.afterLectureReminderEnabled !== false,
    pollNotificationsEnabled: userData.pollNotificationsEnabled !== false,
    placementNotificationsEnabled: userData.placementNotificationsEnabled !== false,
  };
}

/** The account saved by the last successful launch, so the app can open without waiting on the network. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function savedSession(): any | null {
  if (!getToken()) return null;
  return readCachedJson(API_CONFIG.ENDPOINTS.USER_INIT);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Start from the saved account when there is one; checkAuth below still refreshes it from the server
  const [saved] = useState(savedSession);
  const [student, setStudent] = useState<Student | null>(() => (saved ? toStudent(saved) : null));
  const [enrolledSubjects, setEnrolledSubjects] = useState<EnrolledSubject[]>(() =>
    Array.isArray(saved?.subjects) ? saved.subjects : []
  );
  const [isLoadingAuth, setIsLoadingAuth] = useState<boolean>(!saved);
  const hasCompletedInitialCheck = useRef<boolean>(false);
  const hasTrackedAppOpen = useRef<boolean>(false);

  const checkAuth = useCallback(async () => {
    // If no token exists, don't make the request
    const token = getToken();
    if (!token) {
      setStudent(null);
      setEnrolledSubjects([]);
      if (!hasCompletedInitialCheck.current) {
        hasCompletedInitialCheck.current = true;
        setIsLoadingAuth(false);
      }
      return;
    }

    try {
      // Use the combined endpoint for initial load to get both user and enrolled subjects
      const isInitialLoad = !hasCompletedInitialCheck.current;
      const endpoint = isInitialLoad ? API_CONFIG.ENDPOINTS.USER_INIT : API_CONFIG.ENDPOINTS.USER_ME;
      
      const response = await authenticatedFetch(endpoint, {
        method: "GET",
      });

      if (response.ok) {
        const userData = await response.json();
        setStudent(toStudent(userData));
        
        // If using the init endpoint, also set enrolled subjects
        if (isInitialLoad && userData.subjects) {
          setEnrolledSubjects(userData.subjects);
        }
        
        // Track app open event only once per session
        if (!hasTrackedAppOpen.current) {
          hasTrackedAppOpen.current = true;
          trackAppEvent('app_open', {
            platform: Capacitor.isNativePlatform() ? 'mobile' : 'web',
            timestamp: new Date().toISOString(),
          }).catch(console.error);
        }
        
        // Initialize push notifications after successful auth check (if on native platform)
        if (Capacitor.isNativePlatform()) {
          initializePushNotifications().catch(console.error);
        }
      } else if (response.status === 401 || response.status === 404) {
        // Not authenticated or student not found - clear token
        setStudent(null);
        setEnrolledSubjects([]);
        removeToken();
        void clearWidget();
        hasTrackedAppOpen.current = false; // Reset tracking flag on logout
      } else {
        // For other errors (500, network issues, etc.), don't remove token
        // Just log the error and keep current state
        console.warn("Auth check returned non-ok status:", response.status);
      }
    } catch (error) {
      // Network errors or other exceptions - don't remove token
      // The token might still be valid, just the request failed
      console.error("Auth check failed (network error):", error);
      // Don't clear the token on network errors - keep current state
      // The token variable is still in scope from the outer function
    } finally {
      // Only set loading to false on the initial check
      if (!hasCompletedInitialCheck.current) {
        hasCompletedInitialCheck.current = true;
        setIsLoadingAuth(false);
      }
    }
  }, []);

  // Check authentication status on mount
  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // Extract token from URL after OAuth redirect (web flow)
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return; // Skip for mobile
    
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get("token");
    
    if (token) {
      setToken(token);
      // Remove token from URL
      urlParams.delete("token");
      const newUrl = window.location.pathname + (urlParams.toString() ? `?${urlParams.toString()}` : '');
      window.history.replaceState({}, '', newUrl);
      // Re-check auth with new token
      checkAuth();
    }
  }, [checkAuth]);

  // Mobile: listen for deep-link callback and exchange one-time code for JWT token.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let remove: { remove: () => Promise<void> } | undefined;

    (async () => {
      const [{ App }, { Browser }] = await Promise.all([
        import("@capacitor/app"),
        import("@capacitor/browser"),
      ]);

      remove = await App.addListener("appUrlOpen", async ({ url }) => {
        try {
          const parsed = new URL(url);
          const code = parsed.searchParams.get("code");
          const token = parsed.searchParams.get("token");
          const error = parsed.searchParams.get("error");

          if (error) {
            await Browser.close();
            window.dispatchEvent(
              new CustomEvent("auth:error", { detail: decodeURIComponent(error) })
            );
            return;
          }

          // If token is provided directly, use it
          if (token) {
            await Browser.close();
            setToken(token);
            await checkAuth();
            // Initialize push notifications after successful login
            if (Capacitor.isNativePlatform()) {
              initializePushNotifications().catch(console.error);
            }
            window.dispatchEvent(new CustomEvent("auth:success"));
            return;
          }

          // Otherwise, exchange code for token
          if (!code) return;

          await Browser.close();

          const buildNumber = await getAppBuildNumber();
          const exchangeRes = await authenticatedFetch(API_CONFIG.ENDPOINTS.OAUTH_MOBILE_EXCHANGE, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code, buildNumber }),
          });

          if (!exchangeRes.ok) {
            const text = await exchangeRes.text().catch(() => "");
            window.dispatchEvent(
              new CustomEvent("auth:error", {
                detail: text || "Failed to complete login. Please try again.",
              })
            );
            return;
          }

          const exchangeData = await exchangeRes.json();
          if (exchangeData.token) {
            setToken(exchangeData.token);
          }

          await checkAuth();
          // Initialize push notifications after successful login
          if (Capacitor.isNativePlatform()) {
            initializePushNotifications().catch(console.error);
          }
          window.dispatchEvent(new CustomEvent("auth:success"));
        } catch (e) {
          console.error("Failed to handle appUrlOpen:", e);
        }
      });
    })();

    return () => {
      void remove?.remove();
    };
  }, [checkAuth]);

  const handleGoogleLogin = useCallback(async () => {
    // Web: normal redirect
    if (!Capacitor.isNativePlatform()) {
      window.location.href = API_CONFIG.ENDPOINTS.OAUTH_GOOGLE;
      return;
    }

    // Native app: open system browser and return via deep link.
    const { Browser } = await import("@capacitor/browser");
    const redirectUri = "com.attendanceio.app://auth";
    const buildNumber = await getAppBuildNumber();

    const url = `${API_CONFIG.ENDPOINTS.OAUTH_GOOGLE_MOBILE_START}?redirect_uri=${encodeURIComponent(
      redirectUri
    )}&buildNumber=${buildNumber}`;

    await Browser.open({ url });
  }, []);

  const logout = async () => {
    try {
      // Clear FCM token before logout
      if (Capacitor.isNativePlatform()) {
        await clearFcmToken();
      }
      
      // Call logout endpoint (optional, since JWT is stateless)
      try {
        await authenticatedFetch(API_CONFIG.ENDPOINTS.USER_LOGOUT, {
          method: "POST",
        });
      } catch (error) {
        // Ignore logout errors
        console.error("Logout request failed:", error);
      }
    } catch (error) {
      console.error("Logout failed:", error);
    } finally {
      setStudent(null);
      setEnrolledSubjects([]);
      removeToken();
      void clearWidget();
      clearUnreadUpdates();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        student,
        enrolledSubjects,
        isAuthenticated: !!student,
        isLoadingAuth,
        handleGoogleLogin,
        logout,
        checkAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
