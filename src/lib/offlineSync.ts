import { api, type CreateHabitPayload, type HabitItem } from '@/lib/api';

// Re-export type helper if needed; keep offlineSync decoupled from React
export type OfflineActionInput =
  | {
      type: 'CREATE_HABIT';
      tempId: string;
      payload: CreateHabitPayload;
    }
  | {
      type: 'CHECK_IN';
      habitId: string;
    }
  | {
      type: 'REVERT_CHECK_IN';
      habitId: string;
    }
  | {
      type: 'ADD_XP';
      amount: number;
      habitId?: string;
      action?: string;
    }
  | {
      type: 'READ_JOURNAL';
      journalId: string;
    }
  | {
      type: 'CREATE_JOURNAL';
      payload: {
        title: string;
        body: string;
        habitId?: string;
        visibility: 'PUBLIC' | 'PRIVATE';
        category: string;
      };
    };

export type OfflineAction = OfflineActionInput & {
  id: string;
  createdAt: number;
};

export const OFFLINE_QUEUE_KEY = 'streakkeeper_offline_queue_v1';
export const OFFLINE_QUEUE_EVENT = 'streakkeeper-offline-queue-change';

export function isNavigatorOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function isNetworkError(err: unknown): boolean {
  if (isNavigatorOffline()) return true;
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { name?: string; message?: string; status?: number; code?: string };
  if (anyErr.code === 'OFFLINE' || anyErr.status === 503 || anyErr.status === 502 || anyErr.status === 504) {
    return true;
  }
  const msg = String(anyErr.message || '').toLowerCase();
  return (
    anyErr.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('offline')
  );
}

export function loadOfflineQueue(): OfflineAction[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(queue: OfflineAction[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT, { detail: { count: queue.length } }));
  } catch (err) {
    console.warn('Failed to persist offline queue', err);
  }
}

function makeActionId(): string {
  return `oq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function appendActionToQueue(
  queue: OfflineAction[],
  action: OfflineActionInput
): OfflineAction[] {
  if (action.type === 'CHECK_IN') {
    const withoutRevert = queue.filter(
      (q) => !(q.type === 'REVERT_CHECK_IN' && q.habitId === action.habitId)
    );
    const dup = withoutRevert.some((q) => q.type === 'CHECK_IN' && q.habitId === action.habitId);
    if (dup) return withoutRevert;
    const entry: OfflineAction = {
      ...action,
      id: makeActionId(),
      createdAt: Date.now(),
    };
    return [...withoutRevert, entry];
  }
  if (action.type === 'REVERT_CHECK_IN') {
    const hadPendingCheckIn = queue.some(
      (q) => q.type === 'CHECK_IN' && q.habitId === action.habitId
    );
    const withoutCheckIn = queue.filter(
      (q) => !(q.type === 'CHECK_IN' && q.habitId === action.habitId)
    );
    if (hadPendingCheckIn) {
      return withoutCheckIn;
    }
    const dupRevert = withoutCheckIn.some(
      (q) => q.type === 'REVERT_CHECK_IN' && q.habitId === action.habitId
    );
    if (dupRevert) return withoutCheckIn;
    const entry: OfflineAction = {
      ...action,
      id: makeActionId(),
      createdAt: Date.now(),
    };
    return [...withoutCheckIn, entry];
  }
  if (action.type === 'READ_JOURNAL') {
    const dup = queue.some((q) => q.type === 'READ_JOURNAL' && q.journalId === action.journalId);
    if (dup) return queue;
  }

  const entry: OfflineAction = {
    ...action,
    id: makeActionId(),
    createdAt: Date.now(),
  };

  return [...queue, entry];
}

export function enqueueOfflineAction(action: OfflineActionInput): OfflineAction[] {
  const next = appendActionToQueue(loadOfflineQueue(), action);
  saveOfflineQueue(next);
  return next;
}

export interface FlushCallbacks {
  onHabitSynced?: (tempId: string, serverHabit: HabitItem) => void;
  invalidateQueries?: (queryKey: unknown[]) => Promise<void> | void;
}

let activeFlushPromise: Promise<{ syncedCount: number; remainingCount: number }> | null = null;

export async function flushOfflineQueue(
  callbacks: FlushCallbacks = {}
): Promise<{ syncedCount: number; remainingCount: number }> {
  if (isNavigatorOffline()) {
    return { syncedCount: 0, remainingCount: loadOfflineQueue().length };
  }

  if (activeFlushPromise) return activeFlushPromise;

  activeFlushPromise = (async () => {
    let queue = loadOfflineQueue();
    if (queue.length === 0) {
      return { syncedCount: 0, remainingCount: 0 };
    }

    const tempIdMap = new Map<string, string>();
    const remaining: OfflineAction[] = [];
    let syncedCount = 0;

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      try {
        if (item.type === 'CREATE_HABIT') {
          const res = await api.habits.create(item.payload);
          if (res?.habit?.id) {
            tempIdMap.set(item.tempId, res.habit.id);
            callbacks.onHabitSynced?.(item.tempId, res.habit);
          }
          syncedCount++;
        } else if (item.type === 'CHECK_IN') {
          const resolvedId = tempIdMap.get(item.habitId) ?? item.habitId;
          await api.checkins.create(resolvedId);
          syncedCount++;
        } else if (item.type === 'REVERT_CHECK_IN') {
          const resolvedId = tempIdMap.get(item.habitId) ?? item.habitId;
          await api.checkins.revert(resolvedId);
          syncedCount++;
        } else if (item.type === 'ADD_XP') {
          const resolvedId = item.habitId
            ? tempIdMap.get(item.habitId) ?? item.habitId
            : undefined;
          await api.me.addXp({
            amount: item.amount,
            habitId: resolvedId,
            action: item.action,
          });
          syncedCount++;
        } else if (item.type === 'READ_JOURNAL') {
          await fetch(`/api/journals/${item.journalId}/read`, { method: 'POST' });
          syncedCount++;
        } else if (item.type === 'CREATE_JOURNAL') {
          const res = await fetch('/api/journals', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(item.payload),
          });
          if (!res.ok) {
            throw new Error(`HTTP_${res.status}`);
          }
          syncedCount++;
        }
      } catch (err) {
        if (isNetworkError(err)) {
          // Stop flushing on network loss; keep this item and any subsequent items
          remaining.push(item, ...queue.slice(i + 1));
          break;
        }
        // Drop non-retryable validation/conflict/4xx errors (e.g. duplicate check-in) so queue doesn't wedge
        console.warn('Dropped non-retryable offline action:', item.type, err);
      }
    }

    saveOfflineQueue(remaining);

    if (syncedCount > 0 && callbacks.invalidateQueries) {
      const keys = [
        ['habits'],
        ['user-profile'],
        ['habit-heatmap'],
        ['triggers'],
        ['journal-read-status'],
        ['my-journals'],
        ['journal-feed'],
      ];
      for (const k of keys) {
        await callbacks.invalidateQueries(k);
      }
    }

    return { syncedCount, remainingCount: remaining.length };
  })();

  try {
    return await activeFlushPromise;
  } finally {
    activeFlushPromise = null;
  }
}
