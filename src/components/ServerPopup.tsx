import React, { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sparkles, BarChart3, ShieldCheck, Bell, Megaphone, ArrowRight,
  Zap, Gift, Search, Star, Rocket, PartyPopper, Info, CheckCircle, Github,
  MessageCircle, Users, TrendingUp, CalendarDays, GraduationCap,
  type LucideIcon,
  Briefcase,
  BadgeIndianRupee,
  FileText,
} from "lucide-react";
import { SparkIcon } from "@/components/assistant/AssistantFab";
import { originOf, revealFrom } from "@/lib/revealTransition";
import { cn } from "@/lib/utils";
import { API_CONFIG } from "@/lib/api";
import { hasReviewedApp } from "@/lib/feedback";
import { useAuth } from "@/contexts/AuthContext";
import { requestAppReview } from "@/lib/in-app-review";
import { RateAppServerPopup } from "@/components/RateAppServerPopup";
import { AppReviewPopup } from "@/components/AppReviewPopup";
import { StarRepoServerPopup } from "@/components/StarRepoServerPopup";
import { PopupYearChart } from "@/components/PopupYearChart";
import { PopupPollPreview } from "@/components/polls/PopupPollPreview";

/** Features this web bundle ships; sent with the popups request. Add a name when a popup needs it. */
const SUPPORTED_FEATURES = ["polls", "placements", "experiences", "placement_notifications", "app_review", "app_review_required"];
import confetti from "canvas-confetti";

/**
 * Popup JSON (GET /api/app/popups): primaryAction/secondaryAction may use
 * - route + optional action "navigate" (default): go to route
 * - action "rate_app" | "in_app_review": shown in RateAppServerPopup (update-style dialog), not feature UI
 * - action "app_review": shown in AppReviewPopup, where they write an overall review of the app. With
 *   dismissLabel null it is required, and skipped for anyone who already sent one (needs "app_review_required")
 * - action "open_url" + url: opens an external link (Capacitor in-app browser on native,
 *   new tab on web) without closing the popup, so a second action button stays clickable
 *
 * Scheduling `type` (localStorage key = aio_popup_{id}):
 * - once / daily / weekly: unchanged
 * - every_days: re-show after `intervalDays` full days (default 7). Set intervalDays in BE JSON (e.g. 15).
 *
 * A popup with two open_url actions (primary + secondary, e.g. "star both repos") tracks
 * each action's click separately (localStorage key = aio_popup_clicked_{id}_{primary|secondary}).
 * Once BOTH have been clicked it stops showing entirely, regardless of `type`; until then it
 * re-shows on whatever cadence `type` specifies, rendering only the action(s) not yet clicked.
 */

async function openExternalUrl(url: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { Browser } = await import("@capacitor/browser");
      await Browser.open({ url });
      return;
    } catch {
      // fall through to window.open
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

const POPUP_STORAGE_PREFIX = "aio_popup_";
const POPUP_CLICK_STORAGE_PREFIX = "aio_popup_clicked_";
const POPUP_VIEWS_STORAGE_PREFIX = "aio_popup_views_";
/** A required review can be put off with "Later" from this showing on. */
const POSTPONE_FROM_VIEW = 3;

type ActionSlot = "primary" | "secondary";

interface PopupFeature {
  icon: string;
  title: string;
  description: string;
}

interface PopupAction {
  label: string;
  /** Used when action is omitted or "navigate" */
  route?: string;
  /** Overrides navigation when set */
  action?: "navigate" | "rate_app" | "in_app_review" | "app_review" | "open_url";
  /** Used when action is "open_url" */
  url?: string;
  icon?: string;
}

interface ServerPopupData {
  id: string;
  enabled: boolean;
  type: "once" | "daily" | "weekly" | "every_days" | string;
  /** With type every_days: minimum days between impressions (default 7). */
  intervalDays?: number;
  date: string | null;
  /** Hero icon name; "none" hides the hero icon disc. */
  icon?: string;
  title: string;
  subtitle?: string;
  features: PopupFeature[];
  primaryAction: PopupAction | null;
  secondaryAction?: PopupAction | null;
  dismissLabel: string | null;
  showDismiss?: boolean;
  confetti?: boolean;
  /** "gemini": Google-colour rotating ring around the hero icon and a gradient primary button. */
  accent?: "gemini" | string;
  /** Small pill above the title, e.g. "New". */
  badge?: string;
  /** Headline numbers shown as tiles under the subtitle, e.g. 2,940 alumni. */
  stats?: { value: string; label: string }[];
  /**
   * Visual under the stats: "batch_years" = live official average per B.Tech year of study;
   * "poll_preview" = a sample class poll.
   */
  chart?: { source: "batch_years" | "poll_preview" | string; title: string };
}

const ICON_MAP: Record<string, LucideIcon> = {
  sparkles: Sparkles,
  chart: BarChart3,
  shield: ShieldCheck,
  bell: Bell,
  megaphone: Megaphone,
  zap: Zap,
  gift: Gift,
  search: Search,
  star: Star,
  rocket: Rocket,
  party: PartyPopper,
  info: Info,
  check: CheckCircle,
  arrow: ArrowRight,
  github: Github,
  chat: MessageCircle,
  users: Users,
  trend: TrendingUp,
  calendar: CalendarDays,
  graduation: GraduationCap,
  briefcase: Briefcase,
  rupee: BadgeIndianRupee,
  file: FileText,
};

/** `assistant` is the app's own gradient spark, not a Lucide glyph, so it is rendered separately. */
function PopupIcon({ name, className, gradientId }: { name?: string; className?: string; gradientId: string }) {
  if (name === "assistant") return <SparkIcon className={className} gradientId={gradientId} />;
  const Icon = getIcon(name);
  return <Icon className={className} />;
}

function getIcon(name?: string): LucideIcon {
  if (!name) return Sparkles;
  return ICON_MAP[name] || Sparkles;
}

function getTodayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function getWeekKey(): string {
  const now = new Date();
  const jan1 = new Date(now.getFullYear(), 0, 1);
  const week = Math.ceil(
    ((now.getTime() - jan1.getTime()) / 86400000 + jan1.getDay() + 1) / 7
  );
  return `${now.getFullYear()}-W${week}`;
}

const MS_PER_DAY = 86400000;

function parseEveryDaysStored(stored: string | null): number | null {
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored) as { at?: number };
    if (typeof parsed?.at === "number" && !Number.isNaN(parsed.at)) {
      return parsed.at;
    }
  } catch {
    const legacyMs = parseInt(stored, 10);
    if (!Number.isNaN(legacyMs) && legacyMs > 1e12) return legacyMs;
  }
  return null;
}

function isActionClicked(popupId: string, slot: ActionSlot): boolean {
  try {
    return localStorage.getItem(POPUP_CLICK_STORAGE_PREFIX + popupId + "_" + slot) === "1";
  } catch {
    return false;
  }
}

function markActionClicked(popupId: string, slot: ActionSlot): void {
  try {
    localStorage.setItem(POPUP_CLICK_STORAGE_PREFIX + popupId + "_" + slot, "1");
  } catch {
    // Storage unavailable; click tracking is best-effort
  }
}

function isDualLinkPopup(p: ServerPopupData): boolean {
  return p.primaryAction?.action === "open_url" && p.secondaryAction?.action === "open_url";
}

function shouldShowPopup(popup: ServerPopupData): boolean {
  if (
    isDualLinkPopup(popup) &&
    isActionClicked(popup.id, "primary") &&
    isActionClicked(popup.id, "secondary")
  ) {
    return false;
  }

  const key = POPUP_STORAGE_PREFIX + popup.id;
  try {
    const stored = localStorage.getItem(key);

    if (popup.type === "every_days") {
      const days = Math.max(1, Math.floor(Number(popup.intervalDays) || 7));
      const lastMs = parseEveryDaysStored(stored);
      if (lastMs == null) return true;
      const elapsedDays = (Date.now() - lastMs) / MS_PER_DAY;
      return elapsedDays >= days;
    }

    switch (popup.type) {
      case "once":
        return stored !== "shown";
      case "daily":
        return stored !== getTodayStr();
      case "weekly":
        return stored !== getWeekKey();
      default:
        if (popup.type.startsWith("date:") || popup.date) {
          const targetDate = popup.date || popup.type.replace("date:", "");
          if (getTodayStr() !== targetDate) return false;
          return stored !== targetDate;
        }
        return stored !== "shown";
    }
  } catch {
    return false;
  }
}

function isReviewPopup(p: ServerPopupData): boolean {
  const a = p.primaryAction?.action;
  return a === "rate_app" || a === "in_app_review";
}

function isAppReviewPopup(p: ServerPopupData): boolean {
  return p.primaryAction?.action === "app_review";
}

/** Counts one more showing of a popup on this device and returns the total. */
function countPopupView(popupId: string): number {
  const key = POPUP_VIEWS_STORAGE_PREFIX + popupId;
  try {
    const views = (Number(localStorage.getItem(key)) || 0) + 1;
    localStorage.setItem(key, String(views));
    return views;
  } catch {
    // Can't count, so don't trap them behind a required popup.
    return Infinity;
  }
}

function isLinkPopup(p: ServerPopupData): boolean {
  return p.primaryAction?.action === "open_url";
}

function markPopupShown(popup: ServerPopupData): void {
  const key = POPUP_STORAGE_PREFIX + popup.id;
  try {
    if (popup.type === "every_days") {
      localStorage.setItem(key, JSON.stringify({ at: Date.now() }));
      return;
    }
    switch (popup.type) {
      case "once":
        localStorage.setItem(key, "shown");
        break;
      case "daily":
        localStorage.setItem(key, getTodayStr());
        break;
      case "weekly":
        localStorage.setItem(key, getWeekKey());
        break;
      default:
        if (popup.type.startsWith("date:") || popup.date) {
          const targetDate = popup.date || popup.type.replace("date:", "");
          localStorage.setItem(key, targetDate);
        } else {
          localStorage.setItem(key, "shown");
        }
    }
  } catch {
    // Storage unavailable; popup may show again
  }
}

export function ServerPopup() {
  const [popup, setPopup] = useState<ServerPopupData | null>(null);
  const [open, setOpen] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [primaryClicked, setPrimaryClicked] = useState(false);
  const [secondaryClicked, setSecondaryClicked] = useState(false);
  const [canPostpone, setCanPostpone] = useState(false);
  const heroRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  // Placements are for DAU students only; the shared demo login never gets that announcement.
  const { student } = useAuth();
  const isDemoRef = useRef(Boolean(student?.isDemo));
  isDemoRef.current = Boolean(student?.isDemo);

  const fireConfetti = useCallback(() => {
    const duration = 1500;
    const end = Date.now() + duration;

    const burst = () => {
      confetti({
        particleCount: 3,
        angle: 60,
        spread: 55,
        origin: { x: 0, y: 0.7 },
        colors: ["#6366f1", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981", "#3b82f6"],
        zIndex: 9999,
      });
      confetti({
        particleCount: 3,
        angle: 120,
        spread: 55,
        origin: { x: 1, y: 0.7 },
        colors: ["#6366f1", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981", "#3b82f6"],
        zIndex: 9999,
      });
      if (Date.now() < end) requestAnimationFrame(burst);
    };

    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ["#6366f1", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981", "#3b82f6"],
      zIndex: 9999,
    });

    burst();
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const fetchPopups = async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        // Tell the backend which features this bundle has, so it never shows a popup for a
        // feature an older bundle is missing (popups list them in "requires").
        const supports = SUPPORTED_FEATURES.filter((f) => !["placements", "experiences", "app_review", "app_review_required"].includes(f) || !isDemoRef.current);
        const response = await fetch(`${API_CONFIG.ENDPOINTS.POPUPS}?supports=${supports.join(",")}`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (!response.ok) return;
        const data = await response.json();
        const popups: ServerPopupData[] = data.popups || [];

        let toShow: ServerPopupData | undefined;
        for (const p of popups) {
          if (!p.enabled || !shouldShowPopup(p)) continue;
          if (isAppReviewPopup(p) && !p.dismissLabel) {
            // Can't be closed, so only ask when we know they haven't reviewed yet.
            const reviewed = await hasReviewedApp();
            if (reviewed) markPopupShown(p);
            if (reviewed !== false) continue;
          }
          toShow = p;
          break;
        }
        if (cancelled) return;
        if (toShow) {
          const chosen = toShow;
          setPopup(chosen);
          setPrimaryClicked(isActionClicked(toShow.id, "primary"));
          setSecondaryClicked(isActionClicked(toShow.id, "secondary"));
          timer = setTimeout(() => {
            if (isAppReviewPopup(chosen)) setCanPostpone(countPopupView(chosen.id) >= POSTPONE_FROM_VIEW);
            setOpen(true);
            if (!isReviewPopup(chosen) && !isAppReviewPopup(chosen)) {
              setTimeout(() => {
                setIsVisible(true);
                if (chosen.confetti !== false) fireConfetti();
              }, 50);
            }
          }, 600);
        }
      } catch {
        // silently fail
      }
    };

    fetchPopups();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [fireConfetti]);

  const close = () => {
    if (popup) markPopupShown(popup);
    if (popup && (isReviewPopup(popup) || isAppReviewPopup(popup))) {
      setOpen(false);
      return;
    }
    setIsVisible(false);
    setTimeout(() => setOpen(false), 200);
  };

  const runAction = (action: PopupAction | null | undefined, slot: ActionSlot) => {
    if (popup) markPopupShown(popup);
    if (!action) return;
    const behavior = action.action ?? (action.route ? ("navigate" as const) : undefined);

    if (behavior === "rate_app" || behavior === "in_app_review") {
      setOpen(false);
      if (behavior === "rate_app") void requestAppReview({ openPlayStoreOnly: true });
      else void requestAppReview();
      return;
    }

    if (behavior === "open_url") {
      // Opens in an overlay (native) or new tab (web); keep the popup open so a
      // second action button (e.g. a companion repo link) stays clickable.
      if (action.url) void openExternalUrl(action.url);
      if (popup) {
        markActionClicked(popup.id, slot);
        const otherSlot: ActionSlot = slot === "primary" ? "secondary" : "primary";
        if (isDualLinkPopup(popup) && isActionClicked(popup.id, otherSlot)) {
          // Both repo links have now been clicked — dismiss the box immediately.
          close();
          return;
        }
        if (slot === "primary") setPrimaryClicked(true);
        else setSecondaryClicked(true);
      }
      return;
    }

    // The assistant page opens with its "sunrise" from the hero icon, like the launcher does.
    const route = action.route;
    const origin = route === "/assistant" ? originOf(heroRef.current) : null;
    setIsVisible(false);
    setTimeout(() => {
      setOpen(false);
      if (!route) return;
      if (origin) void revealFrom(origin, () => navigate(route));
      else navigate(route);
    }, 200);
  };

  const handlePrimary = () => runAction(popup?.primaryAction, "primary");
  const handleSecondary = () => runAction(popup?.secondaryAction, "secondary");

  if (!popup) return null;

  const showDismiss = isReviewPopup(popup)
    ? Boolean(popup.dismissLabel?.trim())
    : popup.showDismiss !== false && popup.dismissLabel !== null;

  if (isReviewPopup(popup) && popup.primaryAction) {
    return (
      <RateAppServerPopup
        open={open}
        title={popup.title}
        subtitle={popup.subtitle}
        features={popup.features.map((f) => ({ title: f.title, description: f.description }))}
        primaryLabel={popup.primaryAction.label}
        reviewAction={popup.primaryAction.action as "rate_app" | "in_app_review"}
        showDismiss={showDismiss}
        dismissLabel={popup.dismissLabel}
        onLater={close}
        onPrimary={handlePrimary}
      />
    );
  }

  if (isAppReviewPopup(popup) && popup.primaryAction) {
    return (
      <AppReviewPopup
        open={open}
        title={popup.title}
        subtitle={popup.subtitle}
        sendLabel={popup.primaryAction.label}
        dismissLabel={popup.dismissLabel}
        canPostpone={canPostpone}
        onClose={close}
        onLater={() => setOpen(false)}
      />
    );
  }

  if (isLinkPopup(popup) && popup.primaryAction) {
    const dual = isDualLinkPopup(popup);
    const hidePrimary = dual && primaryClicked;
    const hideSecondary = dual && secondaryClicked;
    return (
      <StarRepoServerPopup
        open={open}
        title={popup.title}
        subtitle={popup.subtitle}
        primaryLabel={popup.primaryAction.label}
        onPrimary={handlePrimary}
        hidePrimary={hidePrimary}
        secondaryLabel={popup.secondaryAction?.label}
        onSecondary={popup.secondaryAction ? handleSecondary : undefined}
        hideSecondary={hideSecondary}
        showDismiss={showDismiss}
        dismissLabel={popup.dismissLabel}
        onLater={close}
      />
    );
  }

  const PrimaryIcon = popup.primaryAction?.icon ? getIcon(popup.primaryAction.icon) : ArrowRight;
  const SecondaryIcon = popup.secondaryAction?.icon ? getIcon(popup.secondaryAction.icon) : null;
  const stats = popup.stats?.filter((s) => s.value && s.label) ?? [];
  // Everything below the hero fades up in sequence; stagger index keeps the timing in one place.
  let stagger = 0;
  const rise = (): React.CSSProperties => ({ transitionDelay: `${120 + stagger++ * 60}ms` });
  const riseClass = cn("transition-all duration-300 ease-out", isVisible ? "translate-y-0 opacity-100" : "translate-y-1.5 opacity-0");

  /*
   * Flat card, matched to the approved preview (institute_attendance_popup_preview.html): one
   * surface, tinted icon disc, tiles and feature rows on the slightly darker inner surface, a
   * light primary button, an outlined secondary and a plain-text dismiss. Colours are that
   * preview's dark palette; the app is dark-only, so there is no light variant to keep in step.
   */
  return (
    <Dialog open={open} onOpenChange={(v) => !v && (showDismiss ? close() : undefined)}>
      <DialogContent
        className={cn(
          "w-[92vw] max-w-[360px] gap-0 p-0",
          "rounded-[20px] border-[0.5px] border-white/10 bg-[#1a1a19] text-[#f0efec] shadow-none",
          "max-h-[92svh] overflow-y-auto", // four features + stats can outgrow a small phone
          "[&>button]:hidden",
          "transition-all duration-300 ease-out",
          isVisible ? "scale-100 opacity-100" : "scale-[0.97] opacity-0"
        )}
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => {
          if (!showDismiss) e.preventDefault();
        }}
      >
        {/* Hero */}
        <div className="px-5 pb-3 pt-5 text-center">
          {popup.badge && (
            <div
              className={cn(
                "mb-3 inline-flex items-center gap-1.5 rounded-full bg-[#151515] px-2.5 py-1 text-[11px] font-medium text-[#c3c2b7]",
                riseClass
              )}
              style={rise()}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#6da7ec]" />
              {popup.badge}
            </div>
          )}

          {popup.icon !== "none" && (
            <div
              ref={heroRef}
              className="mx-auto mb-3 flex h-[60px] w-[60px] items-center justify-center rounded-full bg-[#032042]"
            >
              <PopupIcon
                name={popup.icon}
                gradientId={`popup-spark-${popup.id}`}
                className="h-7 w-7 text-[#6da7ec]"
              />
            </div>
          )}

          <DialogTitle className={cn("text-[18px] font-medium leading-tight text-[#f0efec]", riseClass)} style={rise()}>
            {popup.title}
          </DialogTitle>
          {popup.subtitle ? (
            <DialogDescription
              className={cn("mx-auto mt-1.5 max-w-[29ch] text-[12.5px] leading-[1.5] text-[#c3c2b7]", riseClass)}
              style={rise()}
            >
              {popup.subtitle}
            </DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{popup.title}</DialogDescription>
          )}

          {stats.length > 0 && (
            <div
              className={cn("mt-3.5 grid gap-2", stats.length === 1 ? "grid-cols-1" : "grid-cols-2", riseClass)}
              style={rise()}
            >
              {stats.map((st) => (
                <div key={st.label} className="rounded-lg bg-[#151515] px-2.5 py-2.5">
                  <div className="text-[20px] font-medium leading-none tabular-nums text-[#6da7ec]">{st.value}</div>
                  <div className="mt-1 text-[11px] text-[#c3c2b7]">{st.label}</div>
                </div>
              ))}
            </div>
          )}

          {popup.chart?.source === "batch_years" && (
            <PopupYearChart
              title={popup.chart.title}
              visible={isVisible}
              className={cn("mt-2", riseClass)}
              style={rise()}
            />
          )}
          {popup.chart?.source === "poll_preview" && (
            <PopupPollPreview visible={isVisible} className={cn("mt-2", riseClass)} style={rise()} />
          )}
        </div>

        {/* Features */}
        {popup.features.length > 0 && (
          <div className="flex flex-col gap-1.5 px-3.5 pb-1 pt-1">
            {popup.features.map((feature, idx) => (
              <div
                key={idx}
                className={cn("flex items-start gap-2.5 rounded-lg bg-[#151515] px-3 py-2.5", riseClass)}
                style={rise()}
              >
                <PopupIcon
                  name={feature.icon}
                  gradientId={`popup-feature-${popup.id}-${idx}`}
                  className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#6da7ec]"
                />
                <div className="min-w-0 flex-1 text-left">
                  <h3 className="text-[12.5px] font-medium leading-snug text-[#f0efec]">{feature.title}</h3>
                  <p className="mt-px text-[11.5px] leading-[1.45] text-[#c3c2b7]">{feature.description}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Actions */}
        <div className={cn("flex flex-col gap-1.5 p-3.5", riseClass)} style={rise()}>
          {popup.primaryAction && (
            <button
              type="button"
              onClick={handlePrimary}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#f0efec] text-[13px] font-medium text-[#0b0b0b] transition-transform duration-150 active:scale-[0.98]"
            >
              <PrimaryIcon className="h-[15px] w-[15px]" />
              {popup.primaryAction.label}
            </button>
          )}
          {popup.secondaryAction && (
            <button
              type="button"
              onClick={handleSecondary}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border-[0.5px] border-white/20 text-[13px] text-[#f0efec] transition-colors active:bg-white/[0.05]"
            >
              {SecondaryIcon && <SecondaryIcon className="h-[15px] w-[15px]" />}
              {popup.secondaryAction.label}
            </button>
          )}
          {showDismiss && (
            <button
              type="button"
              onClick={close}
              className="min-h-[36px] w-full text-center text-[12px] text-[#898781] transition-colors active:text-[#c3c2b7]"
            >
              {popup.dismissLabel || "Later"}
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
