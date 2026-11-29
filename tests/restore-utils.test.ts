import { describe, it, expect } from 'vitest';
import {
  buildRestorableHabits,
  resolveSelectedHabitId,
  type RestorableHabitItem,
} from '@/lib/restoreUtils';
import type { FreezeStatus, HabitItem } from '@/lib/api';
import type { SharedHabit } from '@/lib/habitsStore';

const RECENT_DATES = ['2026-11-28', '2026-11-27', '2026-11-26'];

const FALLBACK_HABITS: RestorableHabitItem[] = [
  {
    id: 'demo-2',
    userId: 'demo',
    name: 'Workout',
    category: 'FITNESS',
    frequencyType: 'DAILY',
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    targetPerPeriod: null,
    intervalDays: null,
    description: 'Move for 30 minutes',
    startDate: '2026-06-01',
    createdAt: '2026-06-01',
    streak: { current: 5, longest: 10, lastCountedDate: '2026-11-27' },
    restorableDays: ['2026-11-28', '2026-11-27'],
  },
];

function makeServerHabit(id: string, name: string): HabitItem {
  return {
    id,
    userId: 'user-1',
    name,
    category: 'MINDFULNESS',
    frequencyType: 'DAILY',
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    targetPerPeriod: null,
    intervalDays: null,
    description: null,
    startDate: '2026-11-01',
    createdAt: '2026-11-01',
    streak: { current: 1, longest: 1, lastCountedDate: '2026-11-28' },
  };
}

function makeSharedHabit(id: string, name: string): SharedHabit {
  return {
    id,
    name,
    category: 'FITNESS',
    frequencyType: 'DAILY',
    subtitle: 'Daily · Fitness',
    currentCount: 0,
    targetCount: 1,
    isCompleted: false,
    streakDays: 5,
    dots: ['NONE', 'NONE', 'NONE', 'NONE', 'NONE', 'NONE', 'NONE'],
  };
}

describe('buildRestorableHabits', () => {
  it('merges serverHabits with sharedHabits so Workout stays selectable alongside reading and singing', () => {
    const serverHabits: HabitItem[] = [
      makeServerHabit('srv-1', 'reading'),
      makeServerHabit('srv-2', 'singing'),
    ];
    const sharedHabits: SharedHabit[] = [
      makeSharedHabit('srv-1', 'reading'),
      makeSharedHabit('demo-2', 'Workout'),
    ];
    const freezeStatus: FreezeStatus = {
      freezesRemaining: 2,
      nextResetDate: '2026-12-01',
      habits: [{ habitId: 'srv-1', restorableDays: ['2026-11-26'] }],
    };

    const result = buildRestorableHabits({
      serverHabits,
      sharedHabits,
      freezeStatus,
      fallbackHabits: FALLBACK_HABITS,
      recentDates: RECENT_DATES,
    });

    expect(result.map((h) => h.id)).toEqual(['srv-1', 'srv-2', 'demo-2']);
    expect(result.find((h) => h.id === 'srv-1')?.restorableDays).toEqual(['2026-11-26']);
    expect(result.find((h) => h.id === 'srv-2')?.restorableDays).toEqual(['2026-11-28', '2026-11-27']);
    expect(result.find((h) => h.id === 'demo-2')?.name).toBe('Workout');
  });

  it('falls back to fallbackHabits when serverHabits and sharedHabits are both empty', () => {
    const result = buildRestorableHabits({
      serverHabits: [],
      sharedHabits: [],
      freezeStatus: null,
      fallbackHabits: FALLBACK_HABITS,
      recentDates: RECENT_DATES,
    });

    expect(result).toEqual(FALLBACK_HABITS);
  });

  it('includes preferredHabitId from fallbackHabits even if serverHabits exist without it in sharedHabits', () => {
    const serverHabits: HabitItem[] = [
      makeServerHabit('srv-1', 'reading'),
      makeServerHabit('srv-2', 'singing'),
    ];

    const result = buildRestorableHabits({
      serverHabits,
      sharedHabits: [],
      freezeStatus: null,
      fallbackHabits: FALLBACK_HABITS,
      recentDates: RECENT_DATES,
      preferredHabitId: 'demo-2',
    });

    expect(result.map((h) => h.id)).toEqual(['srv-1', 'srv-2', 'demo-2']);
    expect(result.find((h) => h.id === 'demo-2')?.name).toBe('Workout');
  });
  it('returns empty array when allowFallbackWhenEmpty is false and authenticated user has zero habits', () => {
    const result = buildRestorableHabits({
      serverHabits: [],
      sharedHabits: [],
      freezeStatus: null,
      fallbackHabits: FALLBACK_HABITS,
      recentDates: RECENT_DATES,
      allowFallbackWhenEmpty: false,
    });

    expect(result).toEqual([]);
  });
});

describe('resolveSelectedHabitId', () => {
  const habits = [
    { id: 'srv-1' }, // reading
    { id: 'srv-2' }, // singing
    { id: 'demo-2' }, // Workout
  ];

  it('keeps user-selected Workout when restorableHabits updates or refetches', () => {
    const resolved = resolveSelectedHabitId({
      currentSelectedId: 'demo-2',
      habitIdParam: '',
      appliedParam: '__user_selected__',
      restorableHabits: habits,
    });

    expect(resolved.nextSelectedId).toBe('demo-2');
  });

  it('applies habitIdParam once when that habit becomes available, and does not override later manual selection', () => {
    const initial = resolveSelectedHabitId({
      currentSelectedId: '',
      habitIdParam: 'srv-1',
      appliedParam: null,
      restorableHabits: habits,
    });
    expect(initial).toEqual({ nextSelectedId: 'srv-1', nextAppliedParam: 'srv-1' });

    const afterManualSelect = resolveSelectedHabitId({
      currentSelectedId: 'demo-2',
      habitIdParam: 'srv-1',
      appliedParam: 'srv-1',
      restorableHabits: habits,
    });
    expect(afterManualSelect).toEqual({ nextSelectedId: 'demo-2', nextAppliedParam: 'srv-1' });
  });

  it('falls back to the first habit only when no valid selection exists', () => {
    const emptyCurrent = resolveSelectedHabitId({
      currentSelectedId: '',
      habitIdParam: '',
      appliedParam: null,
      restorableHabits: habits,
    });
    expect(emptyCurrent.nextSelectedId).toBe('srv-1');

    const deletedHabit = resolveSelectedHabitId({
      currentSelectedId: 'non-existent',
      habitIdParam: '',
      appliedParam: null,
      restorableHabits: habits,
    });
    expect(deletedHabit.nextSelectedId).toBe('srv-1');
  });

  it('switches from temporary fallback to habitIdParam once async server habits load', () => {
    // Initial render before server habits load: only demo-2 exists
    const step1 = resolveSelectedHabitId({
      currentSelectedId: 'srv-2',
      habitIdParam: 'srv-2',
      appliedParam: null,
      restorableHabits: [{ id: 'demo-2' }],
    });
    expect(step1).toEqual({ nextSelectedId: 'demo-2', nextAppliedParam: null });

    // Server habits arrive: srv-2 is now available and appliedParam was still null
    const step2 = resolveSelectedHabitId({
      currentSelectedId: step1.nextSelectedId,
      habitIdParam: 'srv-2',
      appliedParam: step1.nextAppliedParam,
      restorableHabits: habits,
    });
    expect(step2).toEqual({ nextSelectedId: 'srv-2', nextAppliedParam: 'srv-2' });
  });
});
