import { Injectable } from '@angular/core';

/** localStorage key used by the React app (ra-core store key), so the same browser data is read. */
export const RECENT_CONTACTS_STORAGE_KEY = 'RaStore.contacts.recentlyViewed';
export const MAX_RECENT_CONTACTS = 5;
const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;

interface RecentEntry {
  id: number;
  viewedAt: number;
}

function isRecentEntry(value: unknown): value is RecentEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return typeof entry['id'] === 'number' && typeof entry['viewedAt'] === 'number';
}

/**
 * Contacts the user viewed recently, kept in localStorage (port of useRecentContacts.ts). Only the
 * last MAX_RECENT_CONTACTS distinct contacts count, and only the ones seen in the last 24 hours.
 */
@Injectable({ providedIn: 'root' })
export class RecentContactsService {
  /** Records a view: the contact moves to the front, without duplicates, and the list stays capped. */
  track(id: number): void {
    const others = this.readEntries().filter((entry) => entry.id !== id);
    const kept = others.slice(0, MAX_RECENT_CONTACTS - 1);
    this.writeEntries([{ id, viewedAt: Date.now() }, ...kept]);
  }

  /** Ids of the recently viewed contacts, most recent first (at most MAX_RECENT_CONTACTS). */
  recentIds(): number[] {
    const cutoff = Date.now() - RECENT_WINDOW_MS;
    return this.readEntries()
      .filter((entry) => entry.viewedAt > cutoff)
      .slice(0, MAX_RECENT_CONTACTS)
      .map((entry) => entry.id);
  }

  /** Reads the stored entries; missing or invalid data reads as an empty list. */
  private readEntries(): RecentEntry[] {
    const raw = localStorage.getItem(RECENT_CONTACTS_STORAGE_KEY);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isRecentEntry) : [];
    } catch {
      return [];
    }
  }

  private writeEntries(entries: RecentEntry[]): void {
    localStorage.setItem(RECENT_CONTACTS_STORAGE_KEY, JSON.stringify(entries));
  }
}
