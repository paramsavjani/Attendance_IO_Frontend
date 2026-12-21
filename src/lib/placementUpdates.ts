import { useSyncExternalStore } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { API_CONFIG, authenticatedFetch } from "@/lib/api";

/**
 * Placement updates this student hasn't opened yet, by company id. The server counts them (PlacementUpdates.kt);
 * this copy lets the home tile, the company list and the app icon change the moment a company is opened.
 */
type Unread = Record<string, number>;

const NONE: Unread = {};
let unread: Unread = NONE;
const listeners = new Set<() => void>();
const total = (u: Unread) => Object.values(u).reduce((sum, n) => sum + n, 0);

/** Native side: android/.../AppBadgePlugin.java. App builds before it, and the web, have no icon number. */
const AppBadge = registerPlugin<{ set(options: { count: number }): Promise<void> }>("AppBadge");

function setIconNumber(count: number) {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("AppBadge")) return;
  AppBadge.set({ count }).catch(() => {});
}

export function setUnreadUpdates(next: Unread) {
  unread = next;
  setIconNumber(total(next));
  listeners.forEach((l) => l());
}

export const clearUnreadUpdates = () => setUnreadUpdates(NONE);

let saving: Promise<unknown> = Promise.resolve();
/** Settles once every "seen" sent so far has reached the server (or failed). */
export const savedSeen = () => saving;

function save(path: string) {
  // A failed save only means the number comes back on the next load
  const sent = authenticatedFetch(`${API_CONFIG.BASE_URL}/api/placements/${path}`, { method: "POST" }).catch(() => undefined);
  saving = Promise.all([saving, sent]);
}

/** The student opened this company. Sent even at zero: the page can be reached before the list has loaded. */
export function markSeen(companyId: string) {
  if (unread[companyId]) setUnreadUpdates({ ...unread, [companyId]: 0 });
  save(`${encodeURIComponent(companyId)}/seen`);
}

export function markAllSeen() {
  clearUnreadUpdates();
  save("seen");
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useUnread = () => useSyncExternalStore(subscribe, () => unread);
export const useUnreadTotal = () => useSyncExternalStore(subscribe, () => total(unread));
