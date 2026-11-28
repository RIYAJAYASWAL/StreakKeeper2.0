import { describe, it, expect } from 'vitest';
import {
  INITIAL_DEMO_HABITS,
  mergeHabitsWithServer,
  serverHabitToSharedHabit,
  applyHabitProgressTransition,
  canClaimDailyJournalXp,
  getTodayDateStr,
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
});

