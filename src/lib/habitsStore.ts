'use client';

import { useState, useEffect, useCallback } from 'react';
import { api, type CreateHabitPayload, type HabitItem, type HabitStreak } from '@/lib/api';
import { enqueueOfflineAction, isNavigatorOffline, isNetworkError } from '@/lib/offlineSync';

export interface SharedHabit {
  id: string;
  name: string;
  category: string;
  frequencyType: string;
  subtitle: string;
  currentCount: number;
  targetCount: number;
  isCompleted: boolean;
  streakDays: number;
  dots: ('COMPLETED' | 'FROZEN' | 'NONE')[]; // Mon -> Sun
  hasRestorableMissedDay?: boolean;
  targetPerPeriod?: number | null;
  daysOfWeek?: number[];
  intervalDays?: number | null;
  description?: string | null;
  startDate?: string;
  createdAt?: string;
  streak?: HabitStreak | null;
}

const CATEGORY_LABELS: Record<string, string> = {
  LEARNING: 'Learning',
  FITNESS: 'Fitness',
  HEALTH: 'Health',
  MINDFULNESS: 'Mindfulness',
  PRODUCTIVITY: 'Productivity',
  QUIT_BAD_HABIT: 'Quit Bad Habit',
  OTHER: 'Other',
};

export function formatHabitSubtitle(habit: {
  frequencyType: string;
  category: string;
  targetPerPeriod?: number | null;
}): string {
  const freqLabel =
    habit.frequencyType === 'DAILY'
      ? 'Daily'
      : habit.frequencyType === 'WEEKLY'
        ? `${habit.targetPerPeriod ?? 3}x / week`
        : 'Custom';
  const catLabel = CATEGORY_LABELS[habit.category] || 'Other';
  return `${freqLabel} · ${catLabel}`;
}

export function serverHabitToSharedHabit(
  habit: HabitItem,
  existing?: SharedHabit,
  completedDatesForHabit?: string[]
): SharedHabit {
  const todayStr = getTodayDateStr();
  const lastCountedStr = habit.streak?.lastCountedDate
    ? String(habit.streak.lastCountedDate).slice(0, 10)
    : null;
  const completedInDates = Boolean(completedDatesForHabit?.includes(todayStr));
  const completedOnServer = lastCountedStr === todayStr;
  const isServerHabit = !habit.id.startsWith('demo-') && !habit.id.startsWith('local-');

  // For server habits, derive today's completion strictly from today's server/local check-in
  // so yesterday's Completed state never bleeds into a new calendar day.
  const isCompleted = isServerHabit
    ? completedOnServer || completedInDates
    : existing
      ? existing.isCompleted
      : completedOnServer || completedInDates;

  const serverStreak = habit.streak?.current ?? 0;
  const streakDays = isCompleted
    ? completedOnServer
      ? Math.max(1, serverStreak)
      : Math.max(serverStreak + 1, existing?.isCompleted ? existing.streakDays : 0, 1)
    : serverStreak;

  const targetCount = existing?.targetCount ?? 1;
  const currentCount = isCompleted
    ? targetCount
    : existing?.isCompleted
      ? 0
      : (existing?.currentCount ?? 0);

  return {
    id: habit.id,
    name: habit.name,
    category: habit.category,
    frequencyType: habit.frequencyType,
    subtitle: formatHabitSubtitle(habit),
    currentCount,
    targetCount,
    isCompleted,
    streakDays,
    dots: computeWeeklyDots(isCompleted, streakDays),
    targetPerPeriod: habit.targetPerPeriod ?? null,
    daysOfWeek: habit.daysOfWeek ?? [],
    intervalDays: habit.intervalDays ?? null,
    description: habit.description ?? null,
    startDate: habit.startDate,
    createdAt: habit.createdAt,
    streak: habit.streak
      ? {
        ...habit.streak,
        current: streakDays,
        longest: Math.max(habit.streak.longest, streakDays),
      }
      : {
        current: streakDays,
        longest: streakDays,
        lastCountedDate: isCompleted ? todayStr : null,
      },
  };
}

export function mergeHabitsWithServer(
  currentHabits: SharedHabit[],
  serverHabits: HabitItem[],
  completedDates: Record<string, string[]> = {}
): SharedHabit[] {
  const byId = new Map(currentHabits.map((h) => [h.id, h]));
  const mappedServer = serverHabits.map((sh) =>
    serverHabitToSharedHabit(sh, byId.get(sh.id), completedDates[sh.id])
  );
  // Preserve starter/demo and local-only habits so creating a habit never removes existing habits
  const localOrDemo = currentHabits.filter(
    (h) => h.id.startsWith('demo-') || h.id.startsWith('local-')
  );
  return [...mappedServer, ...localOrDemo];
}

// Get today's index in Mon-Sun (0=Mon, 1=Tue, ..., 6=Sun)
export function getTodayDotIndex(): number {
  const day = new Date().getDay(); // 0 is Sunday, 1 is Monday
  return day === 0 ? 6 : day - 1;
}

export function formatLocalDateStr(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayDateStr(): string {
  return formatLocalDateStr(new Date());
}

/**
 * Compute the current Mon-Sun week range in local calendar dates (YYYY-MM-DD).
 */
export function getCurrentWeekRange(now: Date = new Date()): {
  from: string;
  to: string;
  dates: string[];
} {
  const day = now.getDay(); // 0 is Sun, 1 is Mon...
  const diffToMon = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMon);
  monday.setHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const dates: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    dates.push(formatLocalDateStr(d));
  }

  return {
    from: formatLocalDateStr(monday),
    to: formatLocalDateStr(sunday),
    dates,
  };
}

/**
 * Compute the 7-day Mon-Sun dots for the current week dynamically.
 * Future days in this week are always NONE (cannot be completed yet).
 * Today's dot reflects isCompletedToday.
 * Past days in this week reflect whether the streak covered them.
 */
export function computeWeeklyDots(
  isCompletedToday: boolean,
  streakDays: number
): ('COMPLETED' | 'FROZEN' | 'NONE')[] {
  const todayIdx = getTodayDotIndex();
  const dots: ('COMPLETED' | 'FROZEN' | 'NONE')[] = [
    'NONE',
    'NONE',
    'NONE',
    'NONE',
    'NONE',
    'NONE',
    'NONE',
  ];

  for (let i = 0; i < 7; i++) {
    if (i > todayIdx) {
      dots[i] = 'NONE';
    } else if (i === todayIdx) {
      dots[i] = isCompletedToday ? 'COMPLETED' : 'NONE';
    } else {
      const daysAgo = todayIdx - i;
      const pastStreakThreshold = isCompletedToday ? streakDays - 1 : streakDays;
      if (daysAgo <= pastStreakThreshold) {
        dots[i] = 'COMPLETED';
      } else {
        dots[i] = 'NONE';
      }
    }
  }

  return dots;
}

export const INITIAL_DEMO_HABITS: SharedHabit[] = [
  {
    id: 'demo-1',
    name: 'Read a book',
    category: 'LEARNING',
    frequencyType: 'DAILY',
    subtitle: 'Daily · 30 mins',
    currentCount: 1,
    targetCount: 1,
    isCompleted: true,
    streakDays: 7,
    dots: computeWeeklyDots(true, 7),
  },
  {
    id: 'demo-2',
    name: 'Workout',
    category: 'FITNESS',
    frequencyType: 'DAILY',
    subtitle: 'Daily · 45 mins',
    currentCount: 1,
    targetCount: 1,
    isCompleted: true,
    streakDays: 6,
    dots: computeWeeklyDots(true, 6),
  },
  {
    id: 'demo-3',
    name: 'Drink 2L water',
    category: 'HEALTH',
    frequencyType: 'DAILY',
    subtitle: 'Daily · 2L',
    currentCount: 0,
    targetCount: 1,
    isCompleted: false,
    streakDays: 3,
    dots: computeWeeklyDots(false, 3),
  },
  {
    id: 'demo-4',
    name: 'Meditate',
    category: 'MINDFULNESS',
    frequencyType: 'DAILY',
    subtitle: 'Daily · 10 mins',
    currentCount: 0,
    targetCount: 1,
    isCompleted: false,
    streakDays: 2,
    dots: computeWeeklyDots(false, 2),
  },
  {
    id: 'demo-5',
    name: 'Avoid junk food',
    category: 'QUIT_BAD_HABIT',
    frequencyType: 'DAILY',
    subtitle: 'Daily',
    currentCount: 0,
    targetCount: 1,
    isCompleted: false,
    streakDays: 1,
    dots: computeWeeklyDots(false, 1),
  },
];
export interface FrozenDayEntry {
  date: string;
  reason: string;
  note: string;
}

const HABITS_STORAGE_KEY = 'streakkeeper_habits_v3';
const XP_STORAGE_KEY = 'streakkeeper_xp_v3';
const DATES_STORAGE_KEY = 'streakkeeper_dates_v3';
const FROZEN_STORAGE_KEY = 'streakkeeper_frozen_v3';
const MONTHLY_FREEZES_STORAGE_KEY = 'streakkeeper_monthly_freezes_v1';
const JOURNAL_READ_DATE_STORAGE_KEY = 'streakkeeper_journal_read_date_v3';
const ACTIVE_USER_STORAGE_KEY = 'streakkeeper_active_user_v1';
const LAST_ACTIVE_DATE_STORAGE_KEY = 'streakkeeper_active_date_v1';
const USER_INIT_KEY_PREFIX = 'streakkeeper_user_init_v1:';
const EVENT_NAME = 'streakkeeper-habits-sync-v3';

export const MONTHLY_FREEZE_ALLOWANCE = 3;

export interface MonthlyLocalFreezeState {
  month: string; // YYYY-MM
  used: number;
}

export function getCurrentMonthKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function computeEffectiveFreezesRemaining(
  serverRemaining?: number | null,
  localFreezesUsed: number = 0,
  allowance: number = MONTHLY_FREEZE_ALLOWANCE
): number {
  const base =
    typeof serverRemaining === 'number' && !Number.isNaN(serverRemaining)
      ? Math.max(0, Math.min(allowance, serverRemaining))
      : allowance;
  const used = Math.max(0, Math.floor(localFreezesUsed));
  return Math.max(0, base - used);
}

export function computeFreezesUsedThisMonth(
  effectiveRemaining: number,
  allowance: number = MONTHLY_FREEZE_ALLOWANCE
): number {
  const clampedRemaining = Math.max(0, Math.min(allowance, effectiveRemaining));
  return Math.max(0, allowance - clampedRemaining);
}

export const LEVEL_THRESHOLDS = [0, 150, 350, 600, 850, 1150, 1500, 1900, 2350, 2850];

export function computeDashboardMaxStreak(
  serverHabits?: HabitItem[] | null,
  sharedMaxStreak: number = 0
): number {
  const serverMax =
    Array.isArray(serverHabits) && serverHabits.length > 0
      ? Math.max(...serverHabits.map((h) => h.streak?.current ?? 0), 0)
      : 0;
  return Math.max(serverMax, sharedMaxStreak, 0);
}

export function computeDashboardLongestStreak(
  serverHabits?: HabitItem[] | null,
  sharedHabits: SharedHabit[] = [],
  sharedMaxStreak: number = 0
): number {
  const serverLongest =
    Array.isArray(serverHabits) && serverHabits.length > 0
      ? Math.max(
          ...serverHabits.map((h) => Math.max(h.streak?.longest ?? 0, h.streak?.current ?? 0)),
          0
        )
      : 0;
  const sharedLongest =
    Array.isArray(sharedHabits) && sharedHabits.length > 0
      ? Math.max(
          ...sharedHabits.map((h) => Math.max(h.streak?.longest ?? 0, h.streakDays ?? 0)),
          0
        )
      : 0;
  return Math.max(serverLongest, sharedLongest, sharedMaxStreak, 0);
}

export function levelFromXp(xp: number): number {
  if (xp <= 0) return 1;
  let level = 1;
  while (level < LEVEL_THRESHOLDS.length && LEVEL_THRESHOLDS[level] <= xp) {
    level++;
  }
  return level;
}

export function loadStoredHabits(): SharedHabit[] {
  const storage = getBrowserStorage();
  const activeUserId = getActiveUserId();
  if (!storage) return activeUserId ? [] : INITIAL_DEMO_HABITS;
  try {
    const key = scopedKey(HABITS_STORAGE_KEY, activeUserId);
    const raw = storage.getItem(key);
    if (raw === null) {
      const initialHabits = activeUserId ? [] : INITIAL_DEMO_HABITS;
      storage.setItem(key, JSON.stringify(initialHabits));
      return initialHabits;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const storedFrozen = loadStoredFrozenDates();
      const storedDates = loadStoredDates();
      const todayStr = getTodayDateStr();
      const activeDateKey = scopedKey(LAST_ACTIVE_DATE_STORAGE_KEY, activeUserId);
      const lastActiveDate = storage.getItem(activeDateKey);
      const isNewDay = Boolean(lastActiveDate && lastActiveDate !== todayStr);
      const weekDates = getCurrentWeekRange().dates;
      let changed = false;
      const normalized = parsed.map((h: SharedHabit) => {
        const isDemo = h.id.startsWith('demo-');
        const isDemo2 = h.id === 'demo-2';
        const isLocal = h.id.startsWith('local-');
        const hasTodayDate = Array.isArray(storedDates[h.id]) && storedDates[h.id].includes(todayStr);
        const targetCount = isDemo2 ? 1 : (h.targetCount ?? 1);
        const isCompleted = isDemo
          ? isDemo2
            ? Boolean(h.isCompleted || (h.currentCount ?? 0) >= 1)
            : Boolean(h.isCompleted)
          : isLocal
            ? hasTodayDate
            : isNewDay && !hasTodayDate
              ? false
              : Boolean(h.isCompleted || hasTodayDate);
        const rawCount = isNewDay && !hasTodayDate && !isDemo ? 0 : (h.currentCount ?? 0);
        const currentCount = isCompleted
          ? targetCount
          : isDemo
            ? 0
            : rawCount >= targetCount
              ? 0
              : rawCount;
        const streakDays = isDemo2 && h.streakDays === 5 ? 6 : h.streakDays;
        const freshDots = computeWeeklyDots(isCompleted, streakDays);
        const habitFrozen = storedFrozen[h.id] || [];
        for (const f of habitFrozen) {
          const idx = weekDates.indexOf(f.date);
          if (idx >= 0 && idx < freshDots.length) {
            freshDots[idx] = 'FROZEN';
          }
        }

        if (
          h.targetCount !== targetCount ||
          h.currentCount !== currentCount ||
          h.isCompleted !== isCompleted ||
          h.streakDays !== streakDays ||
          JSON.stringify(h.dots) !== JSON.stringify(freshDots)
        ) {
          changed = true;
        }

        return {
          ...h,
          targetCount,
          currentCount,
          isCompleted,
          streakDays,
          dots: freshDots,
        };
      });
      if (lastActiveDate !== todayStr) {
        storage.setItem(activeDateKey, todayStr);
      }
      if (changed) {
        storage.setItem(key, JSON.stringify(normalized));
      }
      return normalized;
    }
  } catch (err) {
    console.warn('Failed to parse stored habits', err);
  }
  return activeUserId ? [] : INITIAL_DEMO_HABITS;
}

export function loadStoredXp(): number {
  const storage = getBrowserStorage();
  const activeUserId = getActiveUserId();
  const fallbackXp = activeUserId ? 0 : 450;
  if (!storage) return fallbackXp;
  try {
    const key = scopedKey(XP_STORAGE_KEY, activeUserId);
    const raw = storage.getItem(key);
    if (raw !== null) {
      const val = parseInt(raw, 10);
      if (!isNaN(val)) return Math.max(0, val);
    }
    storage.setItem(key, String(fallbackXp));
  } catch { }
  return fallbackXp;
}

export function loadStoredDates(): Record<string, string[]> {
  const storage = getBrowserStorage();
  const activeUserId = getActiveUserId();
  const todayStr = getTodayDateStr();
  const initial: Record<string, string[]> = activeUserId
    ? {}
    : {
      'demo-1': [todayStr],
    };

  if (!storage) return initial;
  try {
    const key = scopedKey(DATES_STORAGE_KEY, activeUserId);
    const raw = storage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        return parsed;
      }
    }
    storage.setItem(key, JSON.stringify(initial));
  } catch { }
  return initial;
}

export function loadLastJournalReadDate(): string | null {
  const storage = getBrowserStorage();
  if (!storage) return null;
  try {
    return storage.getItem(scopedKey(JOURNAL_READ_DATE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function loadStoredFrozenDates(): Record<string, FrozenDayEntry[]> {
  const storage = getBrowserStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(scopedKey(FROZEN_STORAGE_KEY));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        return parsed;
      }
    }
  } catch { }
  return {};
}

export function saveFrozenDates(frozenDates: Record<string, FrozenDayEntry[]>): void {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    storage.setItem(scopedKey(FROZEN_STORAGE_KEY), JSON.stringify(frozenDates));
  } catch { }
}

function getBrowserStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  } catch {
    return null;
  }
}

export function getActiveUserId(): string | null {
  const storage = getBrowserStorage();
  if (!storage) return null;
  try {
    return storage.getItem(ACTIVE_USER_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function scopedKey(baseKey: string, userId: string | null = getActiveUserId()): string {
  return userId ? `${baseKey}:${userId}` : baseKey;
}

function dispatchSyncSnapshot() {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(EVENT_NAME, {
        detail: {
          habits: loadStoredHabits(),
          xp: loadStoredXp(),
          dates: loadStoredDates(),
          frozenDates: loadStoredFrozenDates(),
          localFreezesUsed: loadLocalFreezesUsed(),
          lastJournalReadDate: loadLastJournalReadDate(),
        },
      })
    );
  } catch { }
}

/**
 * Bind client habit/XP/freeze storage to the authenticated user's ID.
 * Brand-new accounts (0 XP and 0 server habits) start cleanly from 0 with empty habits.
 */
export function ensureStoreReadyForUser(user: {
  id: string;
  xp?: number;
  hasServerHabits?: boolean;
}): void {
  const storage = getBrowserStorage();
  if (!storage || !user?.id) return;

  try {
    const prevUserId = storage.getItem(ACTIVE_USER_STORAGE_KEY);
    const initKey = `${USER_INIT_KEY_PREFIX}${user.id}`;
    const alreadyInitialized = storage.getItem(initKey) === '1';

    if (!alreadyInitialized) {
      const serverXp = Math.max(0, user.xp ?? 0);
      const isFreshAccount = serverXp === 0 && !user.hasServerHabits;
      const legacyHabitsRaw = storage.getItem(HABITS_STORAGE_KEY);
      const canMigrateLegacy =
        prevUserId === null && !isFreshAccount && legacyHabitsRaw !== null;

      if (canMigrateLegacy) {
        const legacyKeys = [
          HABITS_STORAGE_KEY,
          XP_STORAGE_KEY,
          DATES_STORAGE_KEY,
          FROZEN_STORAGE_KEY,
          MONTHLY_FREEZES_STORAGE_KEY,
          JOURNAL_READ_DATE_STORAGE_KEY,
        ];
        for (const baseKey of legacyKeys) {
          const val = storage.getItem(baseKey);
          if (val !== null && storage.getItem(scopedKey(baseKey, user.id)) === null) {
            storage.setItem(scopedKey(baseKey, user.id), val);
          }
        }
      } else {
        storage.setItem(scopedKey(HABITS_STORAGE_KEY, user.id), JSON.stringify([]));
        storage.setItem(scopedKey(XP_STORAGE_KEY, user.id), String(serverXp));
        storage.setItem(scopedKey(DATES_STORAGE_KEY, user.id), JSON.stringify({}));
        storage.setItem(scopedKey(FROZEN_STORAGE_KEY, user.id), JSON.stringify({}));
        storage.setItem(
          scopedKey(MONTHLY_FREEZES_STORAGE_KEY, user.id),
          JSON.stringify({ month: getCurrentMonthKey(), used: 0 })
        );
        storage.removeItem(scopedKey(JOURNAL_READ_DATE_STORAGE_KEY, user.id));
      }
      storage.setItem(initKey, '1');
    }

    if (prevUserId !== user.id) {
      storage.setItem(ACTIVE_USER_STORAGE_KEY, user.id);
      dispatchSyncSnapshot();
    }
  } catch { }
}

export function clearActiveStoreUser(): void {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    storage.removeItem(ACTIVE_USER_STORAGE_KEY);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(EVENT_NAME, {
          detail: {
            habits: [],
            xp: 0,
            dates: {},
            frozenDates: {},
            localFreezesUsed: 0,
            lastJournalReadDate: null,
          },
        })
      );
    }
  } catch { }
}

export function loadLocalFreezesUsed(monthKey: string = getCurrentMonthKey()): number {
  const storage = getBrowserStorage();
  if (!storage) return 0;
  try {
    const key = scopedKey(MONTHLY_FREEZES_STORAGE_KEY);
    const raw = storage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MonthlyLocalFreezeState> | null;
      if (parsed && parsed.month === monthKey && typeof parsed.used === 'number' && !Number.isNaN(parsed.used)) {
        return Math.max(0, Math.min(MONTHLY_FREEZE_ALLOWANCE, Math.floor(parsed.used)));
      }
      if (parsed && parsed.month && parsed.month !== monthKey) {
        // New calendar month resets local freeze usage cleanly
        storage.setItem(
          key,
          JSON.stringify({ month: monthKey, used: 0 })
        );
      }
    }
  } catch { }
  return 0;
}

export function consumeLocalFreezeInStorage(monthKey: string = getCurrentMonthKey()): number {
  const current = loadLocalFreezesUsed(monthKey);
  const nextUsed = Math.min(MONTHLY_FREEZE_ALLOWANCE, current + 1);
  const storage = getBrowserStorage();
  if (storage && typeof window !== 'undefined') {
    try {
      storage.setItem(
        scopedKey(MONTHLY_FREEZES_STORAGE_KEY),
        JSON.stringify({ month: monthKey, used: nextUsed })
      );
      window.dispatchEvent(
        new CustomEvent(EVENT_NAME, {
          detail: {
            localFreezesUsed: nextUsed,
          },
        })
      );
    } catch { }
  }
  return nextUsed;
}

export function canClaimDailyJournalXp(
  lastReadDate: string | null,
  todayStr: string = getTodayDateStr()
): boolean {
  return lastReadDate !== todayStr;
}

export function saveState(
  habits: SharedHabit[],
  xp: number,
  dates: Record<string, string[]>
) {
  const storage = getBrowserStorage();
  if (!storage || typeof window === 'undefined') return;
  try {
    storage.setItem(scopedKey(HABITS_STORAGE_KEY), JSON.stringify(habits));
    storage.setItem(scopedKey(XP_STORAGE_KEY), String(xp));
    storage.setItem(scopedKey(DATES_STORAGE_KEY), JSON.stringify(dates));
    storage.setItem(scopedKey(LAST_ACTIVE_DATE_STORAGE_KEY), getTodayDateStr());

    window.dispatchEvent(
      new CustomEvent(EVENT_NAME, {
        detail: {
          habits,
          xp,
          level: levelFromXp(xp),
          dates,
          frozenDates: loadStoredFrozenDates(),
          localFreezesUsed: loadLocalFreezesUsed(),
          lastJournalReadDate: loadLastJournalReadDate(),
        },
      })
    );
  } catch (err) {
    console.warn('Failed to save habits state', err);
  }
}

/**
 * Create a local-only habit (used when offline) and persist it immediately in localStorage.
 */
export function createLocalHabit(input: CreateHabitPayload): SharedHabit {
  const todayStr = getTodayDateStr();
  const habit: SharedHabit = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name,
    category: input.category,
    frequencyType: input.frequencyType || 'DAILY',
    subtitle: formatHabitSubtitle({
      frequencyType: input.frequencyType || 'DAILY',
      category: input.category,
      targetPerPeriod: input.targetPerPeriod ?? null,
    }),
    currentCount: 0,
    targetCount: 1,
    isCompleted: false,
    streakDays: 0,
    dots: computeWeeklyDots(false, 0),
    targetPerPeriod: input.targetPerPeriod ?? null,
    daysOfWeek: input.daysOfWeek ?? [],
    intervalDays: input.intervalDays ?? null,
    description: input.description ?? null,
    startDate: input.startDate || todayStr,
    createdAt: new Date().toISOString(),
    streak: { current: 0, longest: 0, lastCountedDate: null },
  };

  const current = loadStoredHabits();
  const nextHabits = [habit, ...current];
  saveState(nextHabits, loadStoredXp(), loadStoredDates());
  return habit;
}

/**
 * Replace a temporary local-* habit with its synced server HabitItem once online.
 */
export function replaceLocalHabitWithServer(localId: string, serverHabit: HabitItem): void {
  const current = loadStoredHabits();
  const currentDates = loadStoredDates();
  const existingLocal = current.find((h) => h.id === localId);

  if (currentDates[localId]) {
    const mergedDates = new Set([...(currentDates[serverHabit.id] || []), ...currentDates[localId]]);
    currentDates[serverHabit.id] = Array.from(mergedDates);
    delete currentDates[localId];
  }

  const mapped = serverHabitToSharedHabit(
    serverHabit,
    existingLocal,
    currentDates[serverHabit.id]
  );

  const withoutDup = current.filter((h) => h.id !== localId && h.id !== serverHabit.id);
  const nextHabits = [mapped, ...withoutDup];
  saveState(nextHabits, loadStoredXp(), currentDates);
}

/**
 * Sync habit completion toggle and XP delta with backend endpoints, queueing offline if needed.
 */
export async function syncHabitCompletionWithServer(
  habitId: string,
  willBeCompleted: boolean,
  queryClient: { invalidateQueries: (opts: { queryKey: unknown[] }) => Promise<void> | void }
) {
  const isDemo = habitId.startsWith('demo-');
  const isLocal = habitId.startsWith('local-');
  const isServerHabit = !isDemo && !isLocal;

  const queueFallback = () => {
    if (isServerHabit || isLocal) {
      enqueueOfflineAction({
        type: willBeCompleted ? 'CHECK_IN' : 'REVERT_CHECK_IN',
        habitId,
      });
    } else {
      enqueueOfflineAction({
        type: 'ADD_XP',
        amount: willBeCompleted ? 10 : -10,
        habitId,
        action: willBeCompleted ? 'CHECK_IN' : 'REVERT',
      });
    }
  };

  if (isNavigatorOffline()) {
    queueFallback();
    return;
  }

  if (isServerHabit) {
    // create/revert already handle CheckIn, Streak, and XP atomically on the backend
    try {
      if (willBeCompleted) {
        await api.checkins.create(habitId);
      } else {
        await api.checkins.revert(habitId);
      }
    } catch (err) {
      if (isNetworkError(err)) {
        queueFallback();
      } else {
        console.warn('Backend checkin sync failed', err);
      }
    }
  } else if (isLocal) {
    // Queue check-in / revert so it replays cleanly once the local habit syncs
    enqueueOfflineAction({
      type: willBeCompleted ? 'CHECK_IN' : 'REVERT_CHECK_IN',
      habitId,
    });
  } else {
    try {
      await api.me.addXp({
        amount: willBeCompleted ? 10 : -10,
        habitId,
        action: willBeCompleted ? 'CHECK_IN' : 'REVERT',
      });
    } catch (err) {
      if (isNetworkError(err)) {
        queueFallback();
      } else {
        console.warn('Backend XP update error', err);
      }
    }
  }

  queryClient.invalidateQueries({ queryKey: ['user-profile'] });
  queryClient.invalidateQueries({ queryKey: ['habits'] });
  queryClient.invalidateQueries({ queryKey: ['habit-heatmap'] });
  queryClient.invalidateQueries({ queryKey: ['habit-checkins', habitId] });
  queryClient.invalidateQueries({ queryKey: ['habit-detail', habitId] });
  queryClient.invalidateQueries({ queryKey: ['triggers'] });
}

/**
 * Pure state transition for toggling or incrementing a habit's completion and XP (+10 / -10).
 */
export function applyHabitProgressTransition(
  currentHabits: SharedHabit[],
  currentXp: number,
  currentDates: Record<string, string[]>,
  habitId: string,
  nextCount: number,
  willBeCompleted: boolean,
  todayStr: string = getTodayDateStr()
): {
  habits: SharedHabit[];
  xp: number;
  dates: Record<string, string[]>;
} {
  const targetHabit = currentHabits.find((h) => h.id === habitId);
  if (!targetHabit) {
    return { habits: currentHabits, xp: currentXp, dates: currentDates };
  }

  let xpDelta = 0;
  if (willBeCompleted && !targetHabit.isCompleted) {
    xpDelta = 10;
  } else if (!willBeCompleted && targetHabit.isCompleted) {
    xpDelta = -10;
  }

  const nextHabits = currentHabits.map((h) => {
    if (h.id !== habitId) return h;

    const newStreak =
      willBeCompleted && !h.isCompleted
        ? h.streakDays + 1
        : !willBeCompleted && h.isCompleted
          ? Math.max(0, h.streakDays - 1)
          : h.streakDays;

    const newDots = computeWeeklyDots(willBeCompleted, newStreak);

    return {
      ...h,
      currentCount: nextCount,
      isCompleted: willBeCompleted,
      streakDays: newStreak,
      dots: newDots,
      streak: h.streak
        ? {
          ...h.streak,
          current: newStreak,
          longest: Math.max(h.streak.longest, newStreak),
        }
        : h.streak,
    };
  });

  const nextXp = Math.max(0, currentXp + xpDelta);
  const habitDates = currentDates[habitId] ? [...currentDates[habitId]] : [];
  const nextHabitDates = willBeCompleted
    ? habitDates.includes(todayStr)
      ? habitDates
      : [...habitDates, todayStr]
    : habitDates.filter((d) => d !== todayStr);
  const nextDates = { ...currentDates, [habitId]: nextHabitDates };

  return { habits: nextHabits, xp: nextXp, dates: nextDates };
}

/**
 * Hook to read and interact with synchronized habits, XP, level, and heatmap dates
 */
export function useSharedHabits() {
  const [habits, setHabits] = useState<SharedHabit[]>([]);
  const [xp, setXp] = useState<number>(0);
  const [completedDates, setCompletedDates] = useState<Record<string, string[]>>({});
  const [frozenDates, setFrozenDates] = useState<Record<string, FrozenDayEntry[]>>({});
  const [localFreezesUsed, setLocalFreezesUsed] = useState<number>(0);
  const [lastJournalReadDate, setLastJournalReadDate] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    // Initial load
    setHabits(loadStoredHabits());
    setXp(loadStoredXp());
    setCompletedDates(loadStoredDates());
    setFrozenDates(loadStoredFrozenDates());
    setLocalFreezesUsed(loadLocalFreezesUsed());
    setLastJournalReadDate(loadLastJournalReadDate());
    setIsLoaded(true);

    const handleSync = (e: any) => {
      if (e.detail) {
        if (e.detail.habits) setHabits(e.detail.habits);
        if (typeof e.detail.xp === 'number') setXp(e.detail.xp);
        if (e.detail.dates) setCompletedDates(e.detail.dates);
        if (e.detail.frozenDates) setFrozenDates(e.detail.frozenDates);
        if (typeof e.detail.localFreezesUsed === 'number') {
          setLocalFreezesUsed(e.detail.localFreezesUsed);
        }
        if (e.detail.lastJournalReadDate !== undefined) {
          setLastJournalReadDate(e.detail.lastJournalReadDate);
        }
      } else {
        setHabits(loadStoredHabits());
        setXp(loadStoredXp());
        setCompletedDates(loadStoredDates());
        setFrozenDates(loadStoredFrozenDates());
        setLocalFreezesUsed(loadLocalFreezesUsed());
        setLastJournalReadDate(loadLastJournalReadDate());
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (
        e.key &&
        (e.key.startsWith(HABITS_STORAGE_KEY) ||
          e.key.startsWith(XP_STORAGE_KEY) ||
          e.key.startsWith(DATES_STORAGE_KEY) ||
          e.key.startsWith(FROZEN_STORAGE_KEY) ||
          e.key.startsWith(MONTHLY_FREEZES_STORAGE_KEY) ||
          e.key.startsWith(JOURNAL_READ_DATE_STORAGE_KEY) ||
          e.key === ACTIVE_USER_STORAGE_KEY)
      ) {
        setHabits(loadStoredHabits());
        setXp(loadStoredXp());
        setCompletedDates(loadStoredDates());
        setFrozenDates(loadStoredFrozenDates());
        setLocalFreezesUsed(loadLocalFreezesUsed());
        setLastJournalReadDate(loadLastJournalReadDate());
      }
    };

    window.addEventListener(EVENT_NAME, handleSync);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener(EVENT_NAME, handleSync);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  /**
   * Toggle completion directly (clicking the checkbox or Mark Done button)
   * Automatically adds +10 XP and marks today in the heatmap
   */
  const toggleHabit = useCallback((habitId: string) => {
    const todayStr = getTodayDateStr();
    const current = loadStoredHabits();
    const targetHabit = current.find((h) => h.id === habitId);
    if (!targetHabit) return;

    const willBeCompleted = !targetHabit.isCompleted;
    const nextCount = willBeCompleted ? targetHabit.targetCount : 0;
    const { habits: nextHabits, xp: nextXp, dates: nextDates } =
      applyHabitProgressTransition(
        current,
        loadStoredXp(),
        loadStoredDates(),
        habitId,
        nextCount,
        willBeCompleted,
        todayStr
      );

    setHabits(nextHabits);
    setXp(nextXp);
    setCompletedDates(nextDates);
    saveState(nextHabits, nextXp, nextDates);
  }, []);

  /**
   * Increment count step by step (clicking progress bar or count)
   */
  const incrementHabit = useCallback((habitId: string) => {
    const todayStr = getTodayDateStr();
    const current = loadStoredHabits();
    const targetHabit = current.find((h) => h.id === habitId);
    if (!targetHabit) return;

    const nextCount =
      targetHabit.currentCount >= targetHabit.targetCount ? 0 : targetHabit.currentCount + 1;
    const willBeCompleted = nextCount >= targetHabit.targetCount;
    const { habits: nextHabits, xp: nextXp, dates: nextDates } =
      applyHabitProgressTransition(
        current,
        loadStoredXp(),
        loadStoredDates(),
        habitId,
        nextCount,
        willBeCompleted,
        todayStr
      );

    setHabits(nextHabits);
    setXp(nextXp);
    setCompletedDates(nextDates);
    saveState(nextHabits, nextXp, nextDates);
  }, []);

  const isHabitCompletedOnDate = useCallback(
    (habitId: string, dateStr: string): boolean => {
      const dates = completedDates[habitId] || [];
      return dates.includes(dateStr);
    },
    [completedDates]
  );

  const addXp = useCallback((amount: number) => {
    const currentXp = loadStoredXp();
    const nextXp = Math.max(0, currentXp + amount);
    setXp(nextXp);
    saveState(loadStoredHabits(), nextXp, loadStoredDates());
  }, []);

  const claimDailyJournalReadXp = useCallback((): boolean => {
    const todayStr = getTodayDateStr();
    const lastRead = loadLastJournalReadDate();
    if (!canClaimDailyJournalXp(lastRead, todayStr)) {
      return false;
    }

    const storage = getBrowserStorage();
    if (storage) {
      try {
        storage.setItem(scopedKey(JOURNAL_READ_DATE_STORAGE_KEY), todayStr);
      } catch { }
    }

    const nextXp = loadStoredXp() + 5;
    setLastJournalReadDate(todayStr);
    setXp(nextXp);
    saveState(loadStoredHabits(), nextXp, loadStoredDates());
    return true;
  }, []);

  const hasReadJournalToday = lastJournalReadDate === getTodayDateStr();

  const syncServerHabits = useCallback((serverHabits: HabitItem[]) => {
    const current = loadStoredHabits();
    const currentDates = loadStoredDates();
    const merged = mergeHabitsWithServer(current, serverHabits, currentDates);
    if (JSON.stringify(merged) !== JSON.stringify(current)) {
      setHabits(merged);
      saveState(merged, loadStoredXp(), currentDates);
    }
  }, []);

  const addServerHabit = useCallback((habit: HabitItem) => {
    const current = loadStoredHabits();
    const currentDates = loadStoredDates();
    const existing = current.find((h) => h.id === habit.id);
    const mapped = serverHabitToSharedHabit(habit, existing, currentDates[habit.id]);
    const nextHabits = existing
      ? current.map((h) => (h.id === habit.id ? mapped : h))
      : [mapped, ...current];
    setHabits(nextHabits);
    saveState(nextHabits, loadStoredXp(), currentDates);
  }, []);

  const addLocalHabit = useCallback((input: CreateHabitPayload): SharedHabit => {
    const created = createLocalHabit(input);
    setHabits(loadStoredHabits());
    return created;
  }, []);

  const removeHabit = useCallback((habitId: string) => {
    const current = loadStoredHabits();
    const nextHabits = current.filter((h) => h.id !== habitId);
    const currentDates = loadStoredDates();
    if (habitId in currentDates) {
      delete currentDates[habitId];
    }
    setHabits(nextHabits);
    setCompletedDates(currentDates);
    saveState(nextHabits, loadStoredXp(), currentDates);
  }, []);

  const recordRestoredStreak = useCallback(
    (habitId: string, entry: FrozenDayEntry, newStreak?: number) => {
      const currentFrozen = loadStoredFrozenDates();
      const existingList = currentFrozen[habitId] || [];
      const filtered = existingList.filter((f) => f.date !== entry.date);
      const nextFrozen = {
        ...currentFrozen,
        [habitId]: [...filtered, entry],
      };
      saveFrozenDates(nextFrozen);
      setFrozenDates(nextFrozen);

      const weekDates = getCurrentWeekRange().dates;
      const weekIdx = weekDates.indexOf(entry.date);
      const currentHabits = loadStoredHabits();
      const nextHabits = currentHabits.map((h) => {
        if (h.id !== habitId) return h;
        const updatedStreak =
          typeof newStreak === 'number' ? newStreak : Math.max(h.streakDays + 1, 1);
        const nextDots = [...(h.dots || computeWeeklyDots(h.isCompleted, updatedStreak))];
        if (weekIdx >= 0 && weekIdx < nextDots.length) {
          nextDots[weekIdx] = 'FROZEN';
        }
        return {
          ...h,
          streakDays: updatedStreak,
          dots: nextDots,
          streak: h.streak
            ? {
              ...h.streak,
              current: updatedStreak,
              longest: Math.max(h.streak.longest, updatedStreak),
            }
            : {
              current: updatedStreak,
              longest: updatedStreak,
              lastCountedDate: entry.date,
            },
        };
      });

      setHabits(nextHabits);
      saveState(nextHabits, loadStoredXp(), loadStoredDates());
    },
    []
  );

  const consumeLocalFreeze = useCallback(() => {
    const nextUsed = consumeLocalFreezeInStorage();
    setLocalFreezesUsed(nextUsed);
    return nextUsed;
  }, []);

  // Summary computed values
  const completedToday = habits.filter((h) => h.isCompleted).length;
  const totalHabits = habits.length;
  const completionRate = totalHabits > 0 ? Math.round((completedToday / totalHabits) * 100) : 0;
  const maxStreak = habits.length > 0 ? Math.max(...habits.map((h) => h.streakDays)) : 0;
  const level = levelFromXp(xp);

  return {
    habits,
    isLoaded,
    toggleHabit,
    incrementHabit,
    syncServerHabits,
    addServerHabit,
    addLocalHabit,
    removeHabit,
    completedToday,
    totalHabits,
    completionRate,
    maxStreak,
    xp,
    level,
    isHabitCompletedOnDate,
    addXp,
    frozenDates,
    recordRestoredStreak,
    localFreezesUsed,
    consumeLocalFreeze,
    hasReadJournalToday,
    claimDailyJournalReadXp,
  };
}
