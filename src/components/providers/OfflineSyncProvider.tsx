'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  OFFLINE_QUEUE_EVENT,
  OFFLINE_QUEUE_KEY,
  flushOfflineQueue,
  loadOfflineQueue,
} from '@/lib/offlineSync';
import { replaceLocalHabitWithServer } from '@/lib/habitsStore';
import { useToast } from '@/components/ui/Toast';

export function OfflineSyncProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { success: showSuccessToast } = useToast();

  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const runFlush = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const queued = loadOfflineQueue();
    if (queued.length === 0) return;

    setIsSyncing(true);
    try {
      const { syncedCount, remainingCount } = await flushOfflineQueue({
        onHabitSynced: (tempId, serverHabit) => {
          replaceLocalHabitWithServer(tempId, serverHabit);
        },
        invalidateQueries: (queryKey) => queryClient.invalidateQueries({ queryKey }),
      });
      setPendingCount(remainingCount);
      if (syncedCount > 0) {
        showSuccessToast(
          `Synced ${syncedCount} offline ${syncedCount === 1 ? 'change' : 'changes'}`,
          'Back Online'
        );
      }
    } finally {
      setIsSyncing(false);
    }
  }, [queryClient, showSuccessToast]);

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    setPendingCount(loadOfflineQueue().length);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('Service worker registration failed:', err);
      });
    }

    const handleOnline = () => {
      setIsOnline(true);
      runFlush();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleQueueChange = (e: Event) => {
      const detail = (e as CustomEvent<{ count?: number }>).detail;
      if (typeof detail?.count === 'number') {
        setPendingCount(detail.count);
      } else {
        setPendingCount(loadOfflineQueue().length);
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === OFFLINE_QUEUE_KEY) {
        setPendingCount(loadOfflineQueue().length);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(OFFLINE_QUEUE_EVENT, handleQueueChange);
    window.addEventListener('storage', handleStorage);

    // Flush any leftover offline mutations if currently online
    if (typeof navigator === 'undefined' || navigator.onLine) {
      runFlush();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(OFFLINE_QUEUE_EVENT, handleQueueChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, [runFlush]);

  return (
    <>
      {children}

      {(!isOnline || isSyncing) && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-bold shadow-lg border backdrop-blur-md transition-all ${
            isSyncing
              ? 'bg-blue-950/90 text-white border-blue-400/40'
              : 'bg-navy-950/90 text-amber-100 border-amber-400/40'
          }`}
        >
          {isSyncing ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-300" />
              <span>Syncing {pendingCount || ''} offline changes...</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3.5 h-3.5 text-amber-300" />
              <span>
                Offline mode · Changes saved locally
                {pendingCount > 0 ? ` (${pendingCount} pending)` : ''}
              </span>
            </>
          )}
        </div>
      )}
    </>
  );
}
