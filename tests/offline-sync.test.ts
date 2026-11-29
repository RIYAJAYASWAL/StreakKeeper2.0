import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  appendActionToQueue,
  isNetworkError,
  flushOfflineQueue,
  OFFLINE_QUEUE_KEY,
  type OfflineAction,
} from '@/lib/offlineSync';
import { api } from '@/lib/api';

function createMockLocalStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, val: string) => {
      store.set(key, val);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('offlineSync queue and flush', () => {
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const originalNavigator = globalThis.navigator;

  beforeEach(() => {
    const mockStorage = createMockLocalStorage();
    const mockWindow = {
      dispatchEvent: vi.fn(),
    } as unknown as Window & typeof globalThis;

    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true });
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: originalLocalStorage, configurable: true });
    Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true });
  });

  it('deduplicates CHECK_IN and READ_JOURNAL actions in queue', () => {
    let queue: OfflineAction[] = [];
    queue = appendActionToQueue(queue, { type: 'CHECK_IN', habitId: 'h-1' });
    queue = appendActionToQueue(queue, { type: 'CHECK_IN', habitId: 'h-1' });
    queue = appendActionToQueue(queue, { type: 'READ_JOURNAL', journalId: 'j-1' });
    queue = appendActionToQueue(queue, { type: 'READ_JOURNAL', journalId: 'j-1' });

    expect(queue).toHaveLength(2);
  });

  it('detects network errors and offline navigator state', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isNetworkError({ status: 503, code: 'OFFLINE', message: 'Offline' })).toBe(true);
    expect(isNetworkError(new Error('Validation error'))).toBe(false);
  });

  it('flushes CREATE_HABIT and resolves tempId for subsequent CHECK_IN', async () => {
    const serverHabit = {
      id: 'server-h-42',
      userId: 'u1',
      name: 'Stretch',
      category: 'FITNESS' as const,
      frequencyType: 'DAILY' as const,
      daysOfWeek: [],
      startDate: '2026-11-28',
      createdAt: '2026-11-28',
    };

    const createSpy = vi.spyOn(api.habits, 'create').mockResolvedValue({ habit: serverHabit });
    const checkInSpy = vi.spyOn(api.checkins, 'create').mockResolvedValue({
      checkIn: {
        id: 'ci-1',
        habitId: 'server-h-42',
        userId: 'u1',
        localDate: '2026-11-28',
        status: 'COMPLETED',
        createdAt: '2026-11-28',
      },
      streak: { current: 1, longest: 1, lastCountedDate: '2026-11-28' },
    });

    let queue: OfflineAction[] = [];
    queue = appendActionToQueue(queue, {
      type: 'CREATE_HABIT',
      tempId: 'local-123',
      payload: { name: 'Stretch', category: 'FITNESS', frequencyType: 'DAILY' },
    });
    queue = appendActionToQueue(queue, { type: 'CHECK_IN', habitId: 'local-123' });
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));

    const onHabitSynced = vi.fn();
    const invalidateQueries = vi.fn();

    const result = await flushOfflineQueue({ onHabitSynced, invalidateQueries });

    expect(result.syncedCount).toBe(2);
    expect(result.remainingCount).toBe(0);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(onHabitSynced).toHaveBeenCalledWith('local-123', serverHabit);
    expect(checkInSpy).toHaveBeenCalledWith('server-h-42');
    expect(invalidateQueries).toHaveBeenCalled();
  });

  it('stops flushing and preserves remaining items if network drops mid-flush', async () => {
    vi.spyOn(api.me, 'addXp').mockRejectedValue(new TypeError('Failed to fetch'));

    let queue: OfflineAction[] = [];
    queue = appendActionToQueue(queue, { type: 'ADD_XP', amount: 10, action: 'CHECK_IN' });
    queue = appendActionToQueue(queue, { type: 'ADD_XP', amount: 5, action: 'READ_JOURNAL' });
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));

    const result = await flushOfflineQueue();

    expect(result.syncedCount).toBe(0);
    expect(result.remainingCount).toBe(2);
  });

  it('cancels queued CHECK_IN when REVERT_CHECK_IN follows offline, and flushes standalone REVERT_CHECK_IN', async () => {
    let queue: OfflineAction[] = [];
    queue = appendActionToQueue(queue, { type: 'CHECK_IN', habitId: 'h-99' });
    expect(queue).toHaveLength(1);

    // Offline undo cancels pending offline check-in cleanly
    queue = appendActionToQueue(queue, { type: 'REVERT_CHECK_IN', habitId: 'h-99' });
    expect(queue).toHaveLength(0);

    // Undo of an already-synced habit queues REVERT_CHECK_IN and flushes via api.checkins.revert
    const revertSpy = vi.spyOn(api.checkins, 'revert').mockResolvedValue({
      reverted: true,
      streak: { current: 0, longest: 0, lastCountedDate: null },
      xp: 0,
    });
    queue = appendActionToQueue(queue, { type: 'REVERT_CHECK_IN', habitId: 'srv-1' });
    expect(queue).toHaveLength(1);
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));

    const result = await flushOfflineQueue();
    expect(result.syncedCount).toBe(1);
    expect(result.remainingCount).toBe(0);
    expect(revertSpy).toHaveBeenCalledWith('srv-1');
  });
});
