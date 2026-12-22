import { useSyncExternalStore } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { API_CONFIG, authenticatedFetch } from "@/lib/api";
import { readCachedJson, saveToOfflineCache } from "@/lib/offlineCache";

/** The tabs of a company's page that can have updates. */
export type UpdatesTab = "roles" | "selected" | "timeline";
type ByTab = Partial<Record<UpdatesTab, number>>;
/**
 * Placement updates this student hasn't opened yet, by company id and tab. The server counts them
 * (PlacementUpdates.kt); this copy lets every badge change the moment a tab is opened.
 */
type Unread = Record<string, ByTab>;

export const PLACEMENTS_URL = `${API_CONFIG.BASE_URL}/api/placements`;
interface CountedList {
  companies: { id: string; unreadUpdates?: number; unreadByTab?: ByTab }[];
}
const countsOf = (list: CountedList): Unread => Object.fromEntries(list.companies.map((c) => [c.id, c.unreadByTab ?? {}]));
export const countUpdates = (tabs: ByTab | undefined) => Object.values(tabs ?? {}).reduce((sum, n) => sum + n, 0);

const NONE: Unread = {};
/** Starts from the list saved on the phone, so the numbers are there before (or without) the network. */
let unread: Unread = countsOf(readCachedJson<CountedList>(PLACEMENTS_URL) ?? { companies: [] });
const listeners = new Set<() => void>();
const total = (u: Unread) => Object.values(u).reduce((sum, tabs) => sum + countUpdates(tabs), 0);

/** Native side: android/.../AppBadgePlugin.java. App builds before it, and the web, have no icon number. */
const AppBadge = registerPlugin<{ set(options: { count: number }): Promise<void> }>("AppBadge");

function setIconNumber(count: number) {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("AppBadge")) return;
  AppBadge.set({ count }).catch(() => {});
}

function setUnread(next: Unread) {
  unread = next;
  setIconNumber(total(next));
  listeners.forEach((l) => l());
}

export const setUnreadFrom = (list: CountedList) => setUnread(countsOf(list));

export const clearUnreadUpdates = () => setUnread(NONE);

/** What was just read is also taken off the saved list, so it doesn't come back when the app opens offline. */
function setRead(next: Unread) {
  setUnread(next);
  const saved = readCachedJson<CountedList>(PLACEMENTS_URL);
  if (!saved) return;
  const companies = saved.companies.map((c) => ({ ...c, unreadUpdates: countUpdates(next[c.id]), unreadByTab: next[c.id] ?? {} }));
  saveToOfflineCache(PLACEMENTS_URL, JSON.stringify({ ...saved, companies }));
}

let saving: Promise<unknown> = Promise.resolve();
/** Settles once every "seen" sent so far has reached the server (or failed). */
export const savedSeen = () => saving;

function save(path: string) {
  // A failed save only means the number comes back on the next load
  // One after another: two tabs of a company opened quickly would otherwise overwrite each other on the server
  saving = saving.then(() => authenticatedFetch(`${PLACEMENTS_URL}/${path}`, { method: "POST" })).catch(() => undefined);
}

/** The student opened this tab of a company. Sent even at zero: the page can be reached before the list has loaded. */
export function markSeen(companyId: string, tab: UpdatesTab) {
  if (unread[companyId]?.[tab]) setRead({ ...unread, [companyId]: { ...unread[companyId], [tab]: 0 } });
  save(`${encodeURIComponent(companyId)}/seen?tab=${tab}`);
}

export function markAllSeen() {
  setRead(NONE);
  save("seen");
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useUnread = () => useSyncExternalStore(subscribe, () => unread);
export const useUnreadTotal = () => useSyncExternalStore(subscribe, () => total(unread));
