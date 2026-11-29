import type { FreezeStatus, HabitCategory, FrequencyType, HabitItem } from '@/lib/api';
import type { SharedHabit } from '@/lib/habitsStore';

export type RestorableHabitItem = HabitItem & { restorableDays: string[] };

export function buildRestorableHabits(params: {
  serverHabits?: HabitItem[] | null;
  sharedHabits: SharedHabit[];
  freezeStatus?: FreezeStatus | null;
  fallbackHabits: RestorableHabitItem[];
  recentDates: string[];
  preferredHabitId?: string;
  allowFallbackWhenEmpty?: boolean;
}): RestorableHabitItem[] {
  const {
    serverHabits,
    sharedHabits,
    freezeStatus,
    fallbackHabits,
    recentDates,
    preferredHabitId,
    allowFallbackWhenEmpty = true,
  } = params;

  const restorableMap = new Map<string, string[]>();
  if (freezeStatus?.habits) {
    for (const h of freezeStatus.habits) {
      if (h.restorableDays && h.restorableDays.length > 0) {
        restorableMap.set(h.habitId, h.restorableDays);
      }
    }
  }

  const defaultDays = recentDates.slice(0, 2);
  const byId = new Map<string, RestorableHabitItem>();

  // 1. Include server habits (with server restorableDays if present, otherwise recent days)
  if (Array.isArray(serverHabits)) {
    for (const h of serverHabits) {
      const serverDays = restorableMap.get(h.id);
      byId.set(h.id, {
        ...h,
        restorableDays: serverDays && serverDays.length > 0 ? serverDays : defaultDays,
      });
    }
  }

  // 2. Include shared/demo/local habits so Workout, Read a book, etc. remain selectable
  const fallbackById = new Map(fallbackHabits.map((f) => [f.id, f]));
  for (const sh of sharedHabits) {
    if (byId.has(sh.id)) continue;
    const fb = fallbackById.get(sh.id);
    byId.set(sh.id, {
      id: sh.id,
      userId: fb?.userId || 'local-user',
      name: sh.name,
      category: sh.category as HabitCategory,
      frequencyType: sh.frequencyType as FrequencyType,
      daysOfWeek: sh.daysOfWeek ?? fb?.daysOfWeek ?? [],
      targetPerPeriod: sh.targetPerPeriod ?? fb?.targetPerPeriod ?? null,
      intervalDays: sh.intervalDays ?? fb?.intervalDays ?? null,
      description: sh.description ?? fb?.description ?? null,
      startDate: sh.startDate || fb?.startDate || '2026-06-01',
      createdAt: sh.createdAt || fb?.createdAt || '2026-06-01',
      streak: sh.streak ?? fb?.streak ?? {
        current: sh.streakDays,
        longest: sh.streakDays,
        lastCountedDate: null,
      },
      restorableDays: defaultDays,
    });
  }

  // 3. Ensure an explicitly requested fallback habit (e.g. /restore?habitId=demo-2) is always selectable
  if (preferredHabitId && !byId.has(preferredHabitId)) {
    const fb = fallbackById.get(preferredHabitId);
    if (fb) {
      byId.set(fb.id, {
        ...fb,
        restorableDays: restorableMap.get(fb.id) ?? defaultDays,
      });
    }
  }

  const result = Array.from(byId.values());
  if (result.length > 0) return result;
  return allowFallbackWhenEmpty ? fallbackHabits : [];
}

export function resolveSelectedHabitId(params: {
  currentSelectedId: string;
  habitIdParam: string;
  appliedParam: string | null;
  restorableHabits: Array<{ id: string }>;
}): { nextSelectedId: string; nextAppliedParam: string | null } {
  const { currentSelectedId, habitIdParam, appliedParam, restorableHabits } = params;
  if (restorableHabits.length === 0) {
    return { nextSelectedId: '', nextAppliedParam: appliedParam };
  }

  // Apply URL/prop habitIdParam once when that habit becomes available
  if (
    habitIdParam &&
    appliedParam !== habitIdParam &&
    restorableHabits.some((h) => h.id === habitIdParam)
  ) {
    return { nextSelectedId: habitIdParam, nextAppliedParam: habitIdParam };
  }

  // Never override a valid user-chosen selection when queries refetch
  if (currentSelectedId && restorableHabits.some((h) => h.id === currentSelectedId)) {
    return { nextSelectedId: currentSelectedId, nextAppliedParam: appliedParam };
  }

  return {
    nextSelectedId: restorableHabits[0].id,
    nextAppliedParam: appliedParam,
  };
}
