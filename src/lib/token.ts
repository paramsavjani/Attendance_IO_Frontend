import { clearOfflineCache } from './offlineCache';
import { clearQueue } from './offlineQueue';
import { clearReviewDrafts } from './reviewDrafts';
const TOKEN_STORAGE_KEY = 'attendance_io_jwt_token';

/**
 * Get JWT token from localStorage
 */
export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

/**
 * Store JWT token in localStorage
 */
export function setToken(token: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

/**
 * Remove JWT token from localStorage
 */
export function removeToken(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  // Saved data and unsent marks belong to the account that just left
  clearOfflineCache();
  clearQueue();
  clearReviewDrafts();
  localStorage.removeItem('attendance_io_last_sync_at');
}

/**
 * Check if a token exists
 */
export function hasToken(): boolean {
  return getToken() !== null;
}
