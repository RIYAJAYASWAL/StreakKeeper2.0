import { describe, it, expect } from 'vitest';
import { buildRankedLeaderboard } from '@/lib/leaderboardUtils';
import type { LeaderboardEntry } from '@/lib/api';

describe('buildRankedLeaderboard', () => {
  const fallback: LeaderboardEntry[] = [
    { userId: 'g-1', name: 'Jordan Lee', xp: 850, level: 5, image: null, currentStreak: 12, longestStreak: 21, rank: 1 },
    { userId: 'g-2', name: 'Maya Chen', xp: 450, level: 3, image: null, currentStreak: 9, longestStreak: 14, rank: 2 },
    { userId: 'user-self', name: 'You', xp: 450, level: 3, image: null, currentStreak: 7, longestStreak: 14, rank: 3 },
    { userId: 'g-4', name: 'Alex Rivera', xp: 220, level: 2, image: null, currentStreak: 4, longestStreak: 10, rank: 4 },
  ];

  it('does not duplicate the logged-in user when another DB user is named Riya, and replaces 0-streak seed rows', () => {
    const serverEntries: LeaderboardEntry[] = [
      { userId: 'u-alexa', name: 'alexa', xp: 455, level: 3, image: null, currentStreak: 0, longestStreak: 0, rank: 1 },
      { userId: 'u-riya', name: 'Riya', xp: 450, level: 3, image: null, currentStreak: 0, longestStreak: 0, rank: 2 },
      { userId: 'u-jordan', name: 'Jordan Lee', xp: 850, level: 5, image: null, currentStreak: 0, longestStreak: 21, rank: 3 },
      { userId: 'u-maya', name: 'Maya Chen', xp: 450, level: 3, image: null, currentStreak: 0, longestStreak: 14, rank: 4 },
    ];

    const ranked = buildRankedLeaderboard(serverEntries, fallback, {
      id: 'u-alexa',
      name: 'alexa',
      streak: 7,
      longestStreak: 14,
      xp: 455,
      level: 3,
    });

    const alexaRows = ranked.filter((e) => e.name?.toLowerCase() === 'alexa');
    expect(alexaRows).toHaveLength(1);
    expect(ranked[0].name).toBe('Jordan Lee');
    expect(ranked[0].currentStreak).toBe(12);
    expect(ranked[0].rank).toBe(1);
    expect(ranked[1].name).toBe('Maya Chen');
    expect(ranked[1].currentStreak).toBe(9);
    expect(ranked[1].rank).toBe(2);
    expect(ranked[2].name).toBe('alexa');
    expect(ranked[2].currentStreak).toBe(7);
    expect(ranked[2].rank).toBe(3);
  });

  it('ranks the current user #1 when their streak exceeds everyone else and preserves real active DB users', () => {
    const serverEntries: LeaderboardEntry[] = [
      { userId: 'u-alexa', name: 'alexa', xp: 600, level: 4, image: null, currentStreak: 1, longestStreak: 1, rank: 1 },
      { userId: 'u-sam', name: 'Samira Khan', xp: 700, level: 4, image: null, currentStreak: 11, longestStreak: 15, rank: 2 },
    ];

    const ranked = buildRankedLeaderboard(serverEntries, fallback, {
      id: 'u-alexa',
      name: 'alexa',
      streak: 15,
      longestStreak: 15,
      xp: 600,
      level: 4,
    });

    expect(ranked[0].name).toBe('alexa');
    expect(ranked[0].currentStreak).toBe(15);
    expect(ranked[0].rank).toBe(1);
    expect(ranked[1].name).toBe('Jordan Lee');
    expect(ranked[1].currentStreak).toBe(12);
    expect(ranked[2].name).toBe('Samira Khan');
    expect(ranked[2].currentStreak).toBe(11);
  });
});
