import { describe, it, expect } from 'vitest';
import {
  buildPersonalizedHomeInsight,
  buildPersonalizedAiSuggestions,
} from '@/lib/insightUtils';

describe('account-specific AI insight and suggestion fallbacks', () => {
  it('returns different personalized Home insights for different accounts', () => {
    const newAccountInsight = buildPersonalizedHomeInsight({
      userName: 'Sam',
      habits: [],
      triggers: [],
    });

    const alexaInsight = buildPersonalizedHomeInsight({
      userName: 'alexa',
      habits: [
        { id: 'h1', name: 'singing', streakDays: 2, isCompleted: true },
        { id: 'h2', name: 'reading', streakDays: 1, isCompleted: false },
      ],
      triggers: [],
    });

    const workoutAccountInsight = buildPersonalizedHomeInsight({
      userName: 'Riya',
      habits: [
        { id: 'h3', name: 'Workout', streakDays: 7, isCompleted: true },
        { id: 'h4', name: 'Hydrate', streakDays: 3, isCompleted: false },
      ],
      triggers: [
        { key: 'dow:0', label: 'Sundays', count: 4, percentage: 50 },
      ],
    });

    expect(newAccountInsight).toContain('Welcome, Sam!');
    expect(alexaInsight).toContain('"singing" is on a 2-day streak');
    expect(alexaInsight).toContain('"reading"');
    expect(workoutAccountInsight).toContain('"Workout" leads at a 7-day streak');
    expect(workoutAccountInsight).toContain('sundays dips (50%');

    expect(alexaInsight).not.toBe(workoutAccountInsight);
    expect(alexaInsight).not.toBe(newAccountInsight);
  });

  it('builds personalized /ai suggestions per account habits and triggers', () => {
    const emptySuggestions = buildPersonalizedAiSuggestions({
      userName: 'Jordan',
      habits: [],
      triggers: [],
    });
    expect(emptySuggestions[0].title).toContain('Welcome, Jordan!');

    const activeSuggestions = buildPersonalizedAiSuggestions({
      userName: 'alexa',
      habits: [
        { id: 'h1', name: 'singing', category: 'MINDFULNESS', streakDays: 2, isCompleted: true },
        { id: 'h2', name: 'Drink Water', category: 'HEALTH', streakDays: 0, isCompleted: false },
      ],
      triggers: [{ key: 'dow:0', label: 'Sundays', count: 2, percentage: 40 }],
    });

    expect(activeSuggestions.some((s) => s.title.includes('singing'))).toBe(true);
    expect(activeSuggestions.some((s) => s.title.includes('Drink Water'))).toBe(true);
    expect(activeSuggestions.some((s) => s.title.includes('Sundays'))).toBe(true);
  });
});
