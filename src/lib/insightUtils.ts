import type { TriggerPoint } from '@/lib/api';

export interface InsightHabitSummary {
  id: string;
  name: string;
  category?: string;
  streakDays: number;
  isCompleted: boolean;
}

export interface PersonalizedSuggestionItem {
  id: string;
  title: string;
  helper: string;
  category: 'screen' | 'workout' | 'reading' | 'sleep' | 'default';
}

function classifyHabitCategory(habit: InsightHabitSummary): PersonalizedSuggestionItem['category'] {
  const text = `${habit.name} ${habit.category ?? ''}`.toLowerCase();
  if (/workout|exercise|gym|run|fitness|walk|yoga|stretch/.test(text)) return 'workout';
  if (/read|book|journal|write|study|learn|pages/.test(text)) return 'reading';
  if (/sleep|bed|night|rest/.test(text)) return 'sleep';
  if (/screen|phone|device|digital|scroll/.test(text)) return 'screen';
  return 'default';
}

function getRankedHabits(habits: InsightHabitSummary[]): {
  topHabit: InsightHabitSummary | null;
  pendingHabit: InsightHabitSummary | null;
  completedCount: number;
} {
  if (habits.length === 0) {
    return { topHabit: null, pendingHabit: null, completedCount: 0 };
  }
  const sorted = [...habits].sort((a, b) => b.streakDays - a.streakDays);
  return {
    topHabit: sorted[0] ?? null,
    pendingHabit: sorted.find((h) => !h.isCompleted) ?? null,
    completedCount: habits.filter((h) => h.isCompleted).length,
  };
}

/**
 * Derive a fallback Home AI Insight directly from the signed-in account's own habits,
 * streaks, and trigger analytics so different accounts never share identical hardcoded text.
 */
export function buildPersonalizedHomeInsight(params: {
  userName?: string | null;
  habits: InsightHabitSummary[];
  triggers?: TriggerPoint[] | null;
}): string {
  const firstName = params.userName?.trim() ? params.userName.trim().split(' ')[0] : 'there';
  const { habits, triggers } = params;
  const { topHabit, pendingHabit, completedCount } = getRankedHabits(habits);
  const topTrigger = triggers && triggers.length > 0 ? triggers[0] : null;

  if (!topHabit) {
    return `Welcome, ${firstName}! Create your first habit and complete today's check-in to earn your first +10 XP.`;
  }

  if (topTrigger && pendingHabit) {
    return `Hi ${firstName} — "${topHabit.name}" leads at a ${topHabit.streakDays}-day streak. Watch out for ${topTrigger.label.toLowerCase()} dips (${topTrigger.percentage}% of missed days) and check in "${pendingHabit.name}" today.`;
  }

  if (!pendingHabit && completedCount > 0) {
    return `Great consistency, ${firstName}! You've checked in all ${completedCount} habit${completedCount === 1 ? '' : 's'} today, led by "${topHabit.name}" (${topHabit.streakDays}-day streak).`;
  }

  if (topHabit.streakDays > 0 && pendingHabit) {
    return `"${topHabit.name}" is on a ${topHabit.streakDays}-day streak! Complete "${pendingHabit.name}" today to grow your ${habits.length}-habit routine.`;
  }

  const targetName = pendingHabit?.name ?? topHabit.name;
  return `Ready to build momentum, ${firstName}? Mark "${targetName}" done today to start a fresh streak and earn +10 XP.`;
}

/**
 * Derive personalized /ai fallback suggestions tailored to the current user's habits and triggers.
 */
export function buildPersonalizedAiSuggestions(params: {
  userName?: string | null;
  habits: InsightHabitSummary[];
  triggers?: TriggerPoint[] | null;
}): PersonalizedSuggestionItem[] {
  const firstName = params.userName?.trim() ? params.userName.trim().split(' ')[0] : 'there';
  const { habits, triggers } = params;
  const { topHabit, pendingHabit } = getRankedHabits(habits);
  const items: PersonalizedSuggestionItem[] = [];

  if (!topHabit) {
    return [
      {
        id: 'starter-first-habit',
        title: `Welcome, ${firstName}! Add your first daily habit.`,
        helper: 'Start with a tiny 5-minute commitment so checking in feels effortless.',
        category: 'default',
      },
      {
        id: 'starter-first-streak',
        title: 'Aim for your first 3-day streak.',
        helper: 'Each check-in awards +10 XP and unlocks personalized AI patterns once logged.',
        category: 'reading',
      },
      {
        id: 'starter-freezes',
        title: 'You start with 3 Streak Freezes each month.',
        helper: 'If life gets busy, you can restore missed days and log what triggered the skip.',
        category: 'sleep',
      },
    ];
  }

  items.push({
    id: `habit-top-${topHabit.id}`,
    title:
      topHabit.streakDays > 0
        ? `Keep going on "${topHabit.name}" (${topHabit.streakDays}-day streak)!`
        : `Start your first streak with "${topHabit.name}".`,
    helper:
      topHabit.streakDays > 0
        ? 'Consistency builds momentum — pair this habit with an existing daily anchor.'
        : 'Checking in once today gives you a 1-day streak and +10 XP.',
    category: classifyHabitCategory(topHabit),
  });

  if (pendingHabit && pendingHabit.id !== topHabit.id) {
    items.push({
      id: `habit-pending-${pendingHabit.id}`,
      title: `"${pendingHabit.name}" is still open for today.`,
      helper: 'Finish it before bedtime to protect your daily completion rate.',
      category: classifyHabitCategory(pendingHabit),
    });
  }

  if (triggers && triggers.length > 0) {
    const primary = triggers[0];
    items.push({
      id: `trigger-${primary.key}`,
      title: `${primary.label} accounts for ${primary.percentage}% of your missed days.`,
      helper: 'Set a slightly earlier reminder around that window to stay protected.',
      category: /sleep|night|late/i.test(primary.label) ? 'sleep' : 'screen',
    });
  }

  return items;
}
