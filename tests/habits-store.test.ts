import { describe, it, expect, afterEach } from 'vitest';
import {
  INITIAL_DEMO_HABITS,
  MONTHLY_FREEZE_ALLOWANCE,
  mergeHabitsWithServer,
  serverHabitToSharedHabit,
  applyHabitProgressTransition,
  canClaimDailyJournalXp,
  clearActiveStoreUser,
  computeDashboardLongestStreak,
  computeDashboardMaxStreak,
  computeEffectiveFreezesRemaining,
  computeFreezesUsedThisMonth,
  consumeLocalFreezeInStorage,
  ensureStoreReadyForUser,
  getCurrentMonthKey,
  getCurrentWeekRange,
  getTodayDateStr,
  levelFromXp,
  loadLocalFreezesUsed,
  loadStoredDates,
  loadStoredHabits,
  loadStoredXp,
} from '@/lib/habitsStore';
import type { HabitItem } from '@/lib/api';

describe('habitsStore merging and sync', () => {
  const sampleServerHabit: HabitItem = {
    id: 'habit-singing-1',
    userId: 'user-alexa',
    name: 'singing',
    category: 'MINDFULNESS',
    description: 'Practice vocals',
    frequencyType: 'DAILY',
    targetPerPeriod: null,
    daysOfWeek: [],
    intervalDays: null,
    startDate: '2026-11-28T00:00:00.000Z',
    createdAt: '2026-11-28T05:00:00.000Z',
    streak: {
      current: 0,
      longest: 0,
      lastCountedDate: null,
    },
  };

  it('keeps all existing demo habits when a new server habit is created', () => {
    const merged = mergeHabitsWithServer(INITIAL_DEMO_HABITS, [sampleServerHabit]);

    expect(merged.length).toBe(INITIAL_DEMO_HABITS.length + 1);
    expect(merged[0].id).toBe('habit-singing-1');
    expect(merged[0].name).toBe('singing');
    expect(merged[0].subtitle).toBe('Daily · Mindfulness');

    const demoIds = INITIAL_DEMO_HABITS.map((h) => h.id);
    for (const id of demoIds) {
      expect(merged.some((h) => h.id === id)).toBe(true);
    }
  });

  it('preserves local completion state when syncing an existing server habit', () => {
    const existingMapped = serverHabitToSharedHabit(sampleServerHabit);
    const completedLocally = {
      ...existingMapped,
      isCompleted: true,
      currentCount: 1,
      streakDays: 1,
    };

    const merged = mergeHabitsWithServer(
      [completedLocally, ...INITIAL_DEMO_HABITS],
      [sampleServerHabit],
      { [sampleServerHabit.id]: [getTodayDateStr()] }
    );

    const synced = merged.find((h) => h.id === 'habit-singing-1');
    expect(synced?.isCompleted).toBe(true);
    expect(synced?.currentCount).toBe(1);
    expect(synced?.streakDays).toBe(1);
  });

  it('preserves server streak when yesterday was completed and resets stale yesterday isCompleted on rollover', () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    const todayStr = getTodayDateStr();

    const yesterdayServerHabit: HabitItem = {
      ...sampleServerHabit,
      id: 'habit-reading-1',
      name: 'reading',
      streak: { current: 1, longest: 1, lastCountedDate: `${yStr}T00:00:00.000Z` },
    };

    // Case 1 (singing): existing local entry has stale streakDays=0, isCompleted=false while server streak is 1
    const staleSinging = {
      ...serverHabitToSharedHabit({ ...yesterdayServerHabit, id: 'habit-singing-1', name: 'singing' }),
      isCompleted: false,
      streakDays: 0,
    };
    const syncedSinging = serverHabitToSharedHabit(
      { ...yesterdayServerHabit, id: 'habit-singing-1', name: 'singing' },
      staleSinging,
      [yStr]
    );
    expect(syncedSinging.isCompleted).toBe(false);
    expect(syncedSinging.streakDays).toBe(1);

    // Case 2 (reading): existing local entry carried over yesterday's isCompleted=true into today without a check-in today
    const staleReading = {
      ...serverHabitToSharedHabit(yesterdayServerHabit),
      isCompleted: true,
      currentCount: 1,
      streakDays: 1,
    };
    const rolledOverReading = serverHabitToSharedHabit(yesterdayServerHabit, staleReading, [yStr]);
    expect(rolledOverReading.isCompleted).toBe(false);
    expect(rolledOverReading.currentCount).toBe(0);
    expect(rolledOverReading.streakDays).toBe(1);

    // Case 3: once completed today locally (before server refetch), streak advances 1 -> 2
    const completedTodayOptimistic = serverHabitToSharedHabit(
      yesterdayServerHabit,
      rolledOverReading,
      [yStr, todayStr]
    );
    expect(completedTodayOptimistic.isCompleted).toBe(true);
    expect(completedTodayOptimistic.streakDays).toBe(2);

    // And once server confirms today's check-in, streak stays 2
    const confirmedOnServer = serverHabitToSharedHabit(
      {
        ...yesterdayServerHabit,
        streak: { current: 2, longest: 2, lastCountedDate: `${todayStr}T00:00:00.000Z` },
      },
      completedTodayOptimistic,
      [yStr, todayStr]
    );
    expect(confirmedOnServer.isCompleted).toBe(true);
    expect(confirmedOnServer.streakDays).toBe(2);
  });

  it('removes archived server habits on sync while preserving demo habits', () => {
    const existingMapped = serverHabitToSharedHabit(sampleServerHabit);
    const merged = mergeHabitsWithServer(
      [existingMapped, ...INITIAL_DEMO_HABITS],
      []
    );

    expect(merged.some((h) => h.id === 'habit-singing-1')).toBe(false);
    expect(merged.length).toBe(INITIAL_DEMO_HABITS.length);
  });

  it('adds exactly +10 XP on completion and -10 XP on revert', () => {
    const today = getTodayDateStr();
    const uncompleted = serverHabitToSharedHabit(sampleServerHabit);

    const completedResult = applyHabitProgressTransition(
      [uncompleted],
      440,
      {},
      uncompleted.id,
      1,
      true,
      today
    );
    expect(completedResult.xp).toBe(450);
    expect(completedResult.habits[0].isCompleted).toBe(true);
    expect(completedResult.dates[uncompleted.id]).toContain(today);

    const revertedResult = applyHabitProgressTransition(
      completedResult.habits,
      completedResult.xp,
      completedResult.dates,
      uncompleted.id,
      0,
      false,
      today
    );
    expect(revertedResult.xp).toBe(440);
    expect(revertedResult.habits[0].isCompleted).toBe(false);
    expect(revertedResult.dates[uncompleted.id]).not.toContain(today);
  });

  it('allows claiming daily journal +5 XP only once per day', () => {
    expect(canClaimDailyJournalXp(null, '2026-11-28')).toBe(true);
    expect(canClaimDailyJournalXp('2026-11-27', '2026-11-28')).toBe(true);
    expect(canClaimDailyJournalXp('2026-11-28', '2026-11-28')).toBe(false);
  });

  it('computes Mon-Sun week dates using local calendar dates without UTC shifting', () => {
    // Saturday Nov 28, 2026 early morning local time
    const sat = new Date(2026, 10, 28, 0, 15, 0);
    const range = getCurrentWeekRange(sat);

    expect(range.from).toBe('2026-11-23');
    expect(range.to).toBe('2026-11-29');
    expect(range.dates).toEqual([
      '2026-11-23', // Mon
      '2026-11-24', // Tue
      '2026-11-25', // Wed
      '2026-11-26', // Thu
      '2026-11-27', // Fri
      '2026-11-28', // Sat
      '2026-11-29', // Sun
    ]);
  });
});

describe('monthly freeze allowance and persistence', () => {
  const originalWindow = (globalThis as any).window;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = originalWindow;
    }
  });

  function installMockBrowserStorage() {
    const store = new Map<string, string>();
    const listeners = new Map<string, Array<(e: any) => void>>();
    const mockWindow = {
      localStorage: {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
      dispatchEvent: (evt: any) => {
        const list = listeners.get(evt?.type) || [];
        list.forEach((fn) => fn(evt));
        return true;
      },
      addEventListener: () => { },
      removeEventListener: () => { },
    };
    (globalThis as any).window = mockWindow;
    (globalThis as any).CustomEvent =
      (globalThis as any).CustomEvent ||
      class CustomEventShim {
        type: string;
        detail: unknown;
        constructor(type: string, init?: { detail?: unknown }) {
          this.type = type;
          this.detail = init?.detail;
        }
      };
  }

  it('gives 3 monthly freezes and decrements from 3 -> 2 -> 1 -> 0 across restores without resetting to 3', () => {
    installMockBrowserStorage();
    const monthKey = getCurrentMonthKey(new Date(2026, 10, 29));
    expect(monthKey).toBe('2026-11');
    expect(MONTHLY_FREEZE_ALLOWANCE).toBe(3);

    // Server still reports 3 (e.g. demo/local habit restore)
    expect(computeEffectiveFreezesRemaining(3, loadLocalFreezesUsed(monthKey))).toBe(3);
    expect(computeFreezesUsedThisMonth(3)).toBe(0);

    // 1st restore: remaining becomes 2
    const after1 = consumeLocalFreezeInStorage(monthKey);
    expect(after1).toBe(1);
    expect(computeEffectiveFreezesRemaining(3, loadLocalFreezesUsed(monthKey))).toBe(2);
    expect(computeFreezesUsedThisMonth(2)).toBe(1);

    // 2nd restore: remaining becomes 1
    consumeLocalFreezeInStorage(monthKey);
    expect(computeEffectiveFreezesRemaining(3, loadLocalFreezesUsed(monthKey))).toBe(1);
    expect(computeFreezesUsedThisMonth(1)).toBe(2);

    // 3rd restore: remaining becomes 0 and stays capped at 0
    consumeLocalFreezeInStorage(monthKey);
    consumeLocalFreezeInStorage(monthKey);
    expect(loadLocalFreezesUsed(monthKey)).toBe(3);
    expect(computeEffectiveFreezesRemaining(3, loadLocalFreezesUsed(monthKey))).toBe(0);
    expect(computeFreezesUsedThisMonth(0)).toBe(3);
  });

  it('does not double-count server freezes when combined with local freezes, and resets on new month', () => {
    installMockBrowserStorage();
    const nov = '2026-11';
    const dec = '2026-12';

    // 1 local restore (e.g. Workout) + 1 server restore (serverRemaining dropped 3 -> 2)
    consumeLocalFreezeInStorage(nov);
    expect(computeEffectiveFreezesRemaining(2, loadLocalFreezesUsed(nov))).toBe(1);

    // Next month resets both server (3) and local usage (0)
    expect(loadLocalFreezesUsed(dec)).toBe(0);
    expect(computeEffectiveFreezesRemaining(3, loadLocalFreezesUsed(dec))).toBe(3);
  });

  it('starts brand new accounts cleanly at 0 XP, Level 1, 0 habits, and isolates accounts', () => {
    installMockBrowserStorage();
    // Seed legacy unscoped demo data as if prior session existed
    (globalThis as any).window.localStorage.setItem(
      'streakkeeper_habits_v3',
      JSON.stringify(INITIAL_DEMO_HABITS)
    );
    (globalThis as any).window.localStorage.setItem('streakkeeper_xp_v3', '450');

    // Register / sign in brand-new user with 0 XP and 0 server habits
    clearActiveStoreUser();
    ensureStoreReadyForUser({ id: 'new-user-1', xp: 0, hasServerHabits: false });

    expect(loadStoredHabits()).toEqual([]);
    expect(loadStoredXp()).toBe(0);
    expect(levelFromXp(loadStoredXp())).toBe(1);
    expect(loadStoredDates()).toEqual({});
    expect(loadLocalFreezesUsed()).toBe(0);

    // Consume a freeze and earn XP in new-user-1
    consumeLocalFreezeInStorage();
    expect(loadLocalFreezesUsed()).toBe(1);

    // Switch to another brand-new user new-user-2 -> starts isolated from 0
    clearActiveStoreUser();
    ensureStoreReadyForUser({ id: 'new-user-2', xp: 0, hasServerHabits: false });
    expect(loadStoredHabits()).toEqual([]);
    expect(loadStoredXp()).toBe(0);
    expect(loadLocalFreezesUsed()).toBe(0);
  });

  it('computes Home maxDayStreak as Math.max(serverMax, sharedMaxStreak) while keeping new accounts at 0', () => {
    const serverHabits = [
      { ...{ id: 's1', userId: 'u1', name: 'singing', category: 'MINDFULNESS' as const, frequencyType: 'DAILY' as const, daysOfWeek: [], startDate: '2026-11-28', createdAt: '2026-11-28' }, streak: { current: 2, longest: 2, lastCountedDate: '2026-11-29' } },
      { ...{ id: 's2', userId: 'u1', name: 'reading', category: 'HEALTH' as const, frequencyType: 'DAILY' as const, daysOfWeek: [], startDate: '2026-11-28', createdAt: '2026-11-28' }, streak: { current: 1, longest: 1, lastCountedDate: '2026-11-28' } },
    ];
    // Demo account with serverMax=2 and demo habit Read a book=7 -> 7
    expect(computeDashboardMaxStreak(serverHabits, 7)).toBe(7);
    // Server streak exceeds demo -> 10
    expect(computeDashboardMaxStreak([{ ...serverHabits[0], streak: { current: 10, longest: 10, lastCountedDate: '2026-11-29' } }], 7)).toBe(10);
    // Brand-new account -> 0
    expect(computeDashboardMaxStreak([], 0)).toBe(0);
  });

  it('keeps demo starter habits pre-marked while non-demo account habits never auto-mark or roll over done', () => {
    installMockBrowserStorage();
    // Demo mode keeps demo-1 and demo-2 pre-completed
    const demoHabits = loadStoredHabits();
    expect(demoHabits.find((h) => h.id === 'demo-1')?.isCompleted).toBe(true);
    expect(demoHabits.find((h) => h.id === 'demo-2')?.isCompleted).toBe(true);

    // Real account with local + server habits rolled over from yesterday without today's check-in
    clearActiveStoreUser();
    ensureStoreReadyForUser({ id: 'real-acc-1', xp: 10, hasServerHabits: true });
    const storage = (globalThis as any).window.localStorage;
    storage.setItem(
      'streakkeeper_habits_v3:real-acc-1',
      JSON.stringify([
        {
          id: 'local-123',
          name: 'Hydrate',
          category: 'HEALTH',
          frequencyType: 'DAILY',
          subtitle: 'Daily · Health',
          currentCount: 1,
          targetCount: 1,
          isCompleted: true,
          streakDays: 1,
          dots: ['NONE', 'NONE', 'NONE', 'NONE', 'NONE', 'COMPLETED', 'NONE'],
        },
        {
          id: 'srv-456',
          name: 'Journal',
          category: 'MINDFULNESS',
          frequencyType: 'DAILY',
          subtitle: 'Daily · Mindfulness',
          currentCount: 1,
          targetCount: 1,
          isCompleted: true,
          streakDays: 1,
          dots: ['NONE', 'NONE', 'NONE', 'NONE', 'NONE', 'COMPLETED', 'NONE'],
        },
      ])
    );
    storage.setItem(
      'streakkeeper_dates_v3:real-acc-1',
      JSON.stringify({ 'local-123': ['2026-11-28'], 'srv-456': ['2026-11-28'] })
    );
    storage.setItem('streakkeeper_active_date_v1:real-acc-1', '2026-11-28');

    const loaded = loadStoredHabits();
    expect(loaded.every((h) => h.isCompleted === false && h.currentCount === 0)).toBe(true);
  });

  it('computes Settings/Dashboard current and longest streaks across server and shared habits', () => {
    const serverHabit: HabitItem = {
      id: 'srv-streak-1',
      userId: 'user-alexa',
      name: 'Sing',
      category: 'MINDFULNESS',
      description: null,
      frequencyType: 'DAILY',
      targetPerPeriod: null,
      daysOfWeek: [],
      intervalDays: null,
      startDate: '2026-11-20T00:00:00.000Z',
      createdAt: '2026-11-20T00:00:00.000Z',
      streak: { current: 2, longest: 6, lastCountedDate: null },
    };

    expect(computeDashboardMaxStreak([], 4)).toBe(4);
    expect(
      computeDashboardLongestStreak(
        [serverHabit],
        [
          {
            id: 'local-1',
            name: 'Meditate',
            category: 'MINDFULNESS',
            frequencyType: 'DAILY',
            subtitle: 'Daily',
            currentCount: 1,
            targetCount: 1,
            isCompleted: true,
            streakDays: 8,
            dots: ['NONE', 'NONE', 'NONE', 'NONE', 'NONE', 'NONE', 'COMPLETED'],
          },
        ],
        8
      )
    ).toBe(8);
  });
});


