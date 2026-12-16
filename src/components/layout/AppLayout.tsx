import { ReactNode, useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  CalendarDays,
  Search,
  BarChart3,
  User,
} from "lucide-react";
import { AssistantFab, FAB_TOP, useAssistantFabVisible } from "@/components/assistant/AssistantFab";
import { Capacitor } from "@capacitor/core";
import { GlassTabBar, TAB_BAR_HEIGHT } from "@/components/layout/GlassTabBar";
import { FEEDBACK_READ_EVENT, fetchMyFeedback } from "@/lib/feedback";

interface AppLayoutProps {
  children: ReactNode;
}

const navItems = [
  { icon: LayoutDashboard, label: "Home", path: "/dashboard" },
  { icon: Search, label: "Search", path: "/search" },
  { icon: CalendarDays, label: "Timetable", path: "/timetable" },
  { icon: BarChart3, label: "Analytics", path: "/analytics" },
  { icon: User, label: "Profile", path: "/profile" },
];

export function AppLayout({ children }: AppLayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const fabVisible = useAssistantFabVisible();
  /** Unread feedback replies, shown as a dot on the Profile tab so it is visible from any screen. */
  const [feedbackUnread, setFeedbackUnread] = useState(0);

  useEffect(() => {
    let active = true;
    const recount = () =>
      void fetchMyFeedback().then((mine) => {
        if (active) setFeedbackUnread(mine.unreadCount);
      });
    recount();
    window.addEventListener(FEEDBACK_READ_EVENT, recount);
    return () => {
      active = false;
      window.removeEventListener(FEEDBACK_READ_EVENT, recount);
    };
  }, [location.pathname]);

  const isActiveRoute = (path: string) => {
    if (location.pathname === path) return true;

    if (path === "/profile" && location.pathname.startsWith("/my-feedback")) {
      return true;
    }
    if (path === "/analytics" && location.pathname.startsWith("/subject-analysis")) {
      return true;
    }

    return false;
  };

  return (
    <div
      // Exactly the viewport, never taller: the document itself must not scroll, otherwise mobile
      // browsers shift position:fixed elements (nav, launcher) as their toolbar collapses/expands.
      className="h-screen supports-[height:100dvh]:h-[100dvh] overflow-hidden bg-background flex flex-col"
    >
      <main data-scroll-container className="flex-1 flex flex-col overflow-hidden safe-area-top">
        {/* On desktop (md+) the scroll container is full-width so the scrollbar sits at the window
            edge and the content column is centred inside it; on phones it is the column itself. */}
        <div
          key={location.key}
          className="mx-auto min-h-0 w-full max-w-lg flex-1 overflow-y-auto overflow-x-hidden px-4 pt-4 animate-page-enter md:max-w-none"
          // Content scrolls behind the glass nav; the bottom padding is just the nav's height plus
          // the same 12px gap it keeps below itself, so the last row can clear it and nothing more.
          // Where the assistant launcher floats above the nav, the last row can scroll clear of it too.
          style={{
            paddingBottom: fabVisible
              ? `calc(${FAB_TOP} + 0.75rem)`
              : `calc(${TAB_BAR_HEIGHT}px + 2 * 0.75rem + env(safe-area-inset-bottom, 0px))`,
          }}
        >
          {/* Pages use `flex-1` to reach the bottom when short. This wrapper grows with tall pages
              (min-h-full, not h-full) so their content never overflows a fixed box, which used to
              drop the bottom padding and leave the last row touching the nav. */}
          <div className="flex min-h-full flex-col md:mx-auto md:w-full md:max-w-lg">{children}</div>
        </div>
      </main>

      {/* Assistant launcher — independent of the nav, sits above it on the right */}
      <AssistantFab />

      <div aria-hidden className="tab-bar-fade" />

      {/* Floating pill bottom navigation */}
      <nav
        className="fixed bottom-3 left-1/2 z-40 -translate-x-1/2 safe-area-bottom"
      >
        <GlassTabBar
          tabs={navItems}
          selected={navItems.findIndex((item) => isActiveRoute(item.path))}
          badge={feedbackUnread > 0 ? "/profile" : undefined}
          onSelect={(index) => navigate(navItems[index].path)}
        />
      </nav>
    </div>
  );
}
