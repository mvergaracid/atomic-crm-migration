import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RECENT_CONTACTS_STORAGE_KEY, RecentContactsService } from './recent-contacts.service';

const NOW = new Date('2026-12-02T12:00:00Z');
const HOUR_MS = 60 * 60 * 1000;

describe('RecentContactsService', () => {
  let service: RecentContactsService;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    service = new RecentContactsService();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lists a viewed contact once, even when it is viewed again', () => {
    service.track(1);
    service.track(2);

    service.track(1);

    expect(service.recentIds()).toEqual([1, 2]);
  });

  it('moves a revisited contact to the front', () => {
    service.track(1);
    service.track(2);
    service.track(3);

    service.track(1);

    expect(service.recentIds()).toEqual([1, 3, 2]);
  });

  it('keeps only the five most recent contacts', () => {
    for (const id of [1, 2, 3, 4, 5, 6, 7]) {
      service.track(id);
    }

    expect(service.recentIds()).toEqual([7, 6, 5, 4, 3]);
  });

  it('ignores contacts viewed more than 24 hours ago', () => {
    localStorage.setItem(
      RECENT_CONTACTS_STORAGE_KEY,
      JSON.stringify([
        { id: 9, viewedAt: NOW.getTime() - 25 * HOUR_MS },
        { id: 8, viewedAt: NOW.getTime() - 2 * HOUR_MS },
      ]),
    );

    expect(service.recentIds()).toEqual([8]);
  });

  it('reads invalid stored data as an empty list', () => {
    localStorage.setItem(RECENT_CONTACTS_STORAGE_KEY, '{not json');

    expect(service.recentIds()).toEqual([]);
  });
});
