import { trackAppEvent } from "@/contexts/AuthContext";

/**
 * Everything students do on the placements page goes to the events table as one `placements` event
 * type, with `metadata.action` saying what happened (open_list, mark_all_read, search, filter, sort, view_company,
 * tab, role_open, shortlist_open {round, students}, jd_open, portal_link, ask_ai, experiences_open, experiences_search, experience_view, experience_read, jd_read, insights_expand {charts}, insights_collapse, insights_chart_view {chart, position, of}). experience_read and
 * jd_read carry active reading seconds (see useReadTime) and, for experiences, how far they scrolled. The admin
 * site's Placements page reads these.
 */
export type PlacementsAction =
  | "open_list"
  | "mark_all_read"
  | "search"
  | "filter"
  | "sort"
  | "view_company"
  | "tab"
  | "role_open"
  | "shortlist_open"
  | "jd_open"
  | "jd_pdf"
  | "portal_link"
  | "ask_ai"
  | "experiences_open"
  | "experience_share_open"
  | "experience_share_sent"
  | "experience_prompt_tap"
  | "experiences_search"
  | "experience_view"
  | "experience_read"
  | "jd_read"
  | "insights_expand"
  | "insights_collapse"
  | "insights_chart_view";

export function trackPlacements(action: PlacementsAction, meta: Record<string, unknown> = {}) {
  void trackAppEvent("placements", { action, ...meta });
}

/** Where a company page was opened from, passed as router state. */
export type PlacementsFrom = "list" | "top_recruiters" | "home" | "search" | "notification" | "direct";
